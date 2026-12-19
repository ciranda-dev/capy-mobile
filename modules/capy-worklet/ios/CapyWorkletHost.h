// One Bare worklet and its pipe, handled off the JavaScript thread (src/worker/worklet.ts). Bare
// Kit's public API (BareWorklet, BareIPC): the pipe is read on Bare Kit's own queue as soon as it
// has bytes, all of them each time, and written on a queue of this host's own, so JavaScript is
// told once per batch ("readable") and takes the batch whenever it gets to it. Nothing waits on
// the JavaScript thread, and a busy JavaScript thread is never called back for every wake of the
// pipe.
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface CapyWorkletHost : NSObject

// memoryLimit 0: Bare's default. dropAbove > 0: a write that would queue more than that many
// bytes waiting for the worklet is dropped whole (a media frame), 0 never drops (the worker's)
- (instancetype)initWithMemoryLimit:(NSUInteger)memoryLimit
                          dropAbove:(NSUInteger)dropAbove
                         onReadable:(void (^)(void))onReadable;

// Starts the worklet and opens its pipe; blocks until Bare has loaded it, so never on the main or
// the JavaScript thread. Writes made before it are kept and go once it runs
- (void)startWithFilename:(NSString *)filename
                   source:(NSString *)source
                arguments:(NSArray<NSString *> *)arguments;

// Queued, and written to the pipe in order on this host's queue
- (void)write:(NSData *)data;

// Every byte read from the pipe since the last take (nil when none); the next bytes are told
// with onReadable again
- (nullable NSData *)take;

- (void)suspend;
- (void)resume;

// Closes the pipe and ends the worklet; nothing more is read, written or told
- (void)terminate;

@end

NS_ASSUME_NONNULL_END
