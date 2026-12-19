// See CapyWorkletHost.h. Bare Kit's BareIPC wakes its readable block from a dispatch source on the
// pipe, on a queue of its own ("to.holepunch.bare.kit.ipc"), again and again for as long as the pipe
// stays readable, so each wake here reads every byte there is. JavaScript hears "readable" once
// until it takes the batch.
//
// The IPC's blocks are never changed while it runs: the readable block is set once, at start, and
// the writable block never. -[BareIPC poll:] calls whichever block its source woke for without
// checking it, on Bare Kit's queue, while a setter called from any other thread stores nil there
// first and suspends the source after: a wake already on its way then calls nil (EXC_BAD_ACCESS at
// 0x10 in -[BareIPC poll:], 0.0.2 on an iPhone as soon as a call's camera went on: each 345 KB
// frame filled the pipe, so the writable block was set and cleared fifteen times a second). There
// is no public way onto that queue, so this host writes from a queue of its own and, when the pipe
// is full, tries again a little later; and it stops the IPC with -close, which cancels both sources
// and waits for Bare Kit's queue to finish what it was running.
#import "CapyWorkletHost.h"

#import <BareKit/BareKit.h>
#import <os/lock.h>
#import <stdatomic.h>

// The pipe was full: the next try after this long, doubled while the worklet takes nothing, back
// to the first once it took some (a worklet that reads, as a call's do, frees the pipe in well
// under a millisecond; one busy encoding a frame for 10-30 ms is tried a few times in between)
static const double kRetryFirst = 0.0005;
static const double kRetryMost = 0.016;

@implementation CapyWorkletHost {
  NSUInteger _memoryLimit;
  NSUInteger _dropAbove;
  void (^_onReadable)(void);

  // On _queue: the worklet's life and everything written to its pipe
  dispatch_queue_t _queue;
  BareWorklet *_worklet;
  BareIPC *_ipc;
  NSMutableArray<NSData *> *_outgoing;
  NSUInteger _offset;  // bytes of _outgoing[0] already written
  NSUInteger _queued;  // bytes waiting in _outgoing
  BOOL _retrying;      // a flush is set to run again
  double _backoff;     // seconds before that flush
  BOOL _suspended;
  BOOL _dropped;       // a write was dropped (said once)
  atomic_bool _ended;
  atomic_bool _closed; // the worklet's end of the pipe is gone (seen on Bare Kit's queue)

  // Read on Bare Kit's queue, taken on the JavaScript thread
  os_unfair_lock _lock;
  NSMutableData *_incoming;
  BOOL _told;
}

- (instancetype)initWithMemoryLimit:(NSUInteger)memoryLimit
                          dropAbove:(NSUInteger)dropAbove
                         onReadable:(void (^)(void))onReadable {
  self = [super init];
  if (self) {
    _memoryLimit = memoryLimit;
    _dropAbove = dropAbove;
    _onReadable = [onReadable copy];
    _queue = dispatch_queue_create("dev.ciranda.capy.worklet", DISPATCH_QUEUE_SERIAL);
    _outgoing = [NSMutableArray array];
    _incoming = [NSMutableData data];
    _lock = OS_UNFAIR_LOCK_INIT;
    atomic_init(&_ended, false);
    atomic_init(&_closed, false);
  }
  return self;
}

- (void)startWithFilename:(NSString *)filename
                   source:(NSString *)source
                arguments:(NSArray<NSString *> *)arguments {
  if (atomic_load(&_ended)) return;
  BareWorkletConfiguration *options = [BareWorkletConfiguration defaultWorkletConfiguration];
  if (_memoryLimit > 0) options.memoryLimit = _memoryLimit;
  BareWorklet *worklet = [[BareWorklet alloc] initWithConfiguration:options];
  // Blocks until Bare has loaded it (this thread is never the main or the JavaScript one)
  [worklet start:filename source:source encoding:NSUTF8StringEncoding arguments:arguments];
  __weak CapyWorkletHost *weak = self;
  dispatch_sync(_queue, ^{
    if (atomic_load(&self->_ended)) {
      [worklet terminate];
      return;
    }
    self->_worklet = worklet;
    self->_ipc = [[BareIPC alloc] initWithWorklet:worklet];
    // Set once: see the top of this file
    self->_ipc.readable = ^(BareIPC *ipc) {
      [weak readFrom:ipc];
    };
    if (self->_suspended) [worklet suspend];
    [self flush];
  });
}

// On Bare Kit's queue: everything the pipe holds, at once
- (void)readFrom:(BareIPC *)ipc {
  // Ending, or closed: the IPC is being closed on _queue, which stops these wakes
  if (atomic_load(&_ended) || atomic_load(&_closed)) return;
  BOOL got = NO;
  BOOL closed = NO;
  for (;;) {
    NSData *data = [ipc read];
    if (data == nil) break; // nothing more for now
    // BareKit.m (manual reference counting) returns the NSData it allocs from -read without an
    // autorelease: the reference it hands over is ours to let go of, on top of ARC's own, or
    // every byte read stays in memory (measured: 4 MB a second in a video call, never freed)
    CFRelease((__bridge CFTypeRef) data);
    if (data.length == 0) {
      closed = YES; // the worklet's end of the pipe is gone
      break;
    }
    os_unfair_lock_lock(&_lock);
    [_incoming appendData:data];
    os_unfair_lock_unlock(&_lock);
    got = YES;
  }
  if (closed && !atomic_exchange(&_closed, true)) {
    // its readable source would wake for ever on a closed pipe: closed on _queue, as terminate
    // closes it, never by clearing the block
    dispatch_async(_queue, ^{
      [self closePipe];
    });
  }
  if (!got) return;
  os_unfair_lock_lock(&_lock);
  BOOL tell = !_told && _incoming.length > 0;
  if (tell) _told = YES;
  os_unfair_lock_unlock(&_lock);
  if (tell) _onReadable();
}

- (nullable NSData *)take {
  os_unfair_lock_lock(&_lock);
  _told = NO;
  NSData *data = nil;
  if (_incoming.length > 0) {
    data = _incoming;
    _incoming = [NSMutableData data];
  }
  os_unfair_lock_unlock(&_lock);
  return data;
}

// Nothing is queued once the pipe is closed: the worklet would never take it
- (void)write:(NSData *)data {
  if (data.length == 0 || atomic_load(&_ended) || atomic_load(&_closed)) return;
  dispatch_async(_queue, ^{
    if (atomic_load(&self->_ended) || atomic_load(&self->_closed)) return;
    if (self->_dropAbove > 0 && self->_queued + data.length > self->_dropAbove) {
      if (!self->_dropped) {
        self->_dropped = YES;
        NSLog(@"capy-worklet: the worklet is behind, writes are dropped until it catches up");
      }
      return;
    }
    self->_dropped = NO;
    [self->_outgoing addObject:data];
    self->_queued += data.length;
    [self flush];
  });
}

// On _queue: as much as the pipe takes, in order; the rest a little later
- (void)flush {
  if (atomic_load(&_ended) || _ipc == nil) return;
  BOOL moved = NO;
  while (_outgoing.count > 0) {
    NSData *head = _outgoing[0];
    NSUInteger left = head.length - _offset;
    NSData *rest = _offset == 0
                     ? head
                     : [NSData dataWithBytesNoCopy:(void *) ((const uint8_t *) head.bytes + _offset)
                                            length:left
                                      freeWhenDone:NO];
    NSInteger written = [_ipc write:rest];
    if (written < 0) {
      // the pipe is gone: nothing more can go
      [_outgoing removeAllObjects];
      _queued = 0;
      _offset = 0;
      return;
    }
    if (written > 0) moved = YES;
    _queued -= (NSUInteger) written;
    if ((NSUInteger) written < left) {
      _offset += (NSUInteger) written;
      [self retryAfterMoving:moved];
      return;
    }
    _offset = 0;
    [_outgoing removeObjectAtIndex:0];
  }
  _backoff = 0;
}

// On _queue: the pipe is full; one flush on its way at a time (a write meanwhile flushes at once)
- (void)retryAfterMoving:(BOOL)moved {
  if (_retrying) return;
  _retrying = YES;
  _backoff = moved || _backoff == 0 ? kRetryFirst : MIN(_backoff * 2, kRetryMost);
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t) (_backoff * NSEC_PER_SEC)), _queue, ^{
    self->_retrying = NO;
    [self flush];
  });
}

// On _queue: stops the pipe's dispatch sources (-close waits for Bare Kit's queue to finish the
// wake it is running, and none comes after), then lets the IPC go. Its blocks stay as they are
- (void)closePipe {
  BareIPC *ipc = _ipc;
  if (ipc == nil) return;
  _ipc = nil;
  [ipc close];
  [_outgoing removeAllObjects];
  _queued = 0;
  _offset = 0;
}

- (void)suspend {
  dispatch_async(_queue, ^{
    if (atomic_load(&self->_ended) || self->_suspended) return;
    self->_suspended = YES;
    [self->_worklet suspend];
  });
}

- (void)resume {
  dispatch_async(_queue, ^{
    if (atomic_load(&self->_ended) || !self->_suspended) return;
    self->_suspended = NO;
    [self->_worklet resume];
  });
}

- (void)terminate {
  if (atomic_exchange(&_ended, true)) return;
  dispatch_sync(_queue, ^{
    [self closePipe];
    [self->_worklet terminate];
    self->_worklet = nil;
  });
  os_unfair_lock_lock(&_lock);
  _incoming = [NSMutableData data];
  os_unfair_lock_unlock(&_lock);
}

@end
