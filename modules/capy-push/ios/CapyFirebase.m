#import "CapyFirebase.h"

#if __has_include(<FirebaseCore/FirebaseCore.h>) && __has_include(<FirebaseMessaging/FirebaseMessaging.h>) && __has_include(<FirebaseInstallations/FirebaseInstallations.h>)
#import <FirebaseCore/FirebaseCore.h>
#import <FirebaseInstallations/FirebaseInstallations.h>
#import <FirebaseMessaging/FirebaseMessaging.h>
#define CAPY_FIREBASE 1
#else
#define CAPY_FIREBASE 0
#endif

static NSString *const NOT_HERE = @"This build has no push";

static NSString *_Nullable messageOf(NSError *_Nullable error) {
  return error ? (error.localizedDescription ?: @"Push failed") : nil;
}

@implementation CapyFirebase

+ (BOOL)available {
#if CAPY_FIREBASE
  return [[NSBundle mainBundle] pathForResource:@"GoogleService-Info" ofType:@"plist"] != nil;
#else
  return NO;
#endif
}

+ (void)startWithAPNSToken:(NSData *)token done:(CapyFirebaseDone)done {
#if CAPY_FIREBASE
  if (![self available]) return done(NOT_HERE);
  dispatch_async(dispatch_get_main_queue(), ^{
    if ([FIRApp defaultApp] == nil) [FIRApp configure];
    [FIRMessaging messaging].APNSToken = token;
    [[FIRMessaging messaging] tokenWithCompletion:^(NSString *_Nullable fcm, NSError *_Nullable error) {
      done(error ? messageOf(error) : (fcm.length > 0 ? nil : @"No push token"));
    }];
  });
#else
  done(NOT_HERE);
#endif
}

+ (void)subscribe:(NSString *)topic done:(CapyFirebaseDone)done {
#if CAPY_FIREBASE
  if ([FIRApp defaultApp] == nil) return done(@"Push isn't started");
  [[FIRMessaging messaging] subscribeToTopic:topic completion:^(NSError *_Nullable error) {
    done(messageOf(error));
  }];
#else
  done(NOT_HERE);
#endif
}

+ (void)unsubscribe:(NSString *)topic done:(CapyFirebaseDone)done {
#if CAPY_FIREBASE
  if ([FIRApp defaultApp] == nil) return done(@"Push isn't started");
  [[FIRMessaging messaging] unsubscribeFromTopic:topic completion:^(NSError *_Nullable error) {
    done(messageOf(error));
  }];
#else
  done(NOT_HERE);
#endif
}

+ (void)stop:(CapyFirebaseDone)done {
#if CAPY_FIREBASE
  if (![self available]) return done(nil);
  dispatch_async(dispatch_get_main_queue(), ^{
    if ([FIRApp defaultApp] == nil) [FIRApp configure];
    [[FIRMessaging messaging] deleteDataWithCompletion:^(NSError *_Nullable error) {
      if (error) return done(messageOf(error));
      [[FIRInstallations installations] deleteWithCompletion:^(NSError *_Nullable error) {
        done(messageOf(error));
      }];
    }];
  });
#else
  done(nil);
#endif
}

@end
