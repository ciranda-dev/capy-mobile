#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface CapyWorkletHost : NSObject

- (instancetype)initWithMemoryLimit:(NSUInteger)memoryLimit
                          dropAbove:(NSUInteger)dropAbove
                         onReadable:(void (^)(void))onReadable;

- (void)startWithFilename:(NSString *)filename
                   source:(NSString *)source
                arguments:(NSArray<NSString *> *)arguments;

- (void)write:(NSData *)data;

- (nullable NSData *)take;

- (void)suspend;
- (void)resume;

- (void)terminate;

@end

NS_ASSUME_NONNULL_END
