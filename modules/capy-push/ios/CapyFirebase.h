// Firebase Messaging behind plain Objective-C (CapyPushModule.swift calls it), so the Swift module
// never imports Firebase's headers: a build without push compiles the same calls as stubs that say
// so. Firebase is dormant until start: nothing configures it, fetches a token or swizzles before the
// person turns notifications while Capy is closed on (Info.plist: FirebaseAppDelegateProxyEnabled,
// FirebaseMessagingAutoInitEnabled and FirebaseDataCollectionDefaultEnabled are NO, with-push.js)
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

typedef void (^CapyFirebaseDone)(NSString *_Nullable error);

@interface CapyFirebase : NSObject

// Firebase Messaging is in this build and the app carries its GoogleService-Info.plist
+ (BOOL)available;
// Configures Firebase (once), hands it the APNs token expo-notifications got, and fetches the
// Firebase token the topics hang on
+ (void)startWithAPNSToken:(NSData *)token done:(CapyFirebaseDone)done;
+ (void)subscribe:(NSString *)topic done:(CapyFirebaseDone)done;
+ (void)unsubscribe:(NSString *)topic done:(CapyFirebaseDone)done;
// Turned off: Firebase deletes its token (every topic goes with it) and the installation's id
+ (void)stop:(CapyFirebaseDone)done;

@end

NS_ASSUME_NONNULL_END
