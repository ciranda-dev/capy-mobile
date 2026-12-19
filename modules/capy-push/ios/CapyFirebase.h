#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

typedef void (^CapyFirebaseDone)(NSString *_Nullable error);

@interface CapyFirebase : NSObject

+ (BOOL)available;
+ (void)startWithAPNSToken:(NSData *)token done:(CapyFirebaseDone)done;
+ (void)subscribe:(NSString *)topic done:(CapyFirebaseDone)done;
+ (void)unsubscribe:(NSString *)topic done:(CapyFirebaseDone)done;
+ (void)stop:(CapyFirebaseDone)done;

@end

NS_ASSUME_NONNULL_END
