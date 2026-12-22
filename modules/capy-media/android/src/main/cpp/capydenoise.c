#include <jni.h>
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

typedef struct DFState DFState;

DFState *df_create(const char *path, float atten_lim, const char *log_level);
size_t df_get_frame_length(DFState *st);
float df_process_frame(DFState *st, float *input, float *output);
void df_free(DFState *st);

typedef struct {
  DFState *df;
  size_t hop;
  float *in;
  float *out;
} Denoise;

JNIEXPORT jlong JNICALL
Java_dev_ciranda_capy_media_CapyDenoise_nativeCreate(JNIEnv *env, jclass cls, jfloat limit) {
  Denoise *denoise = calloc(1, sizeof(Denoise));
  if (!denoise) return 0;
  denoise->df = df_create("", limit, NULL);
  if (denoise->df) denoise->hop = df_get_frame_length(denoise->df);
  // the microphone's 960-sample pieces are cut into whole frames
  if (denoise->hop && 960 % denoise->hop == 0) {
    denoise->in = malloc(960 * sizeof(float));
    denoise->out = malloc(denoise->hop * sizeof(float));
  }
  if (!denoise->in || !denoise->out) {
    if (denoise->df) df_free(denoise->df);
    free(denoise->in);
    free(denoise->out);
    free(denoise);
    return 0;
  }
  return (jlong)(intptr_t)denoise;
}

JNIEXPORT jboolean JNICALL
Java_dev_ciranda_capy_media_CapyDenoise_nativeProcess(JNIEnv *env, jclass cls, jlong handle,
                                                      jfloatArray samples) {
  Denoise *denoise = (Denoise *)(intptr_t)handle;
  jsize count = (*env)->GetArrayLength(env, samples);
  if (count != 960) return JNI_FALSE;
  (*env)->GetFloatArrayRegion(env, samples, 0, count, denoise->in);
  for (size_t at = 0; at < 960; at += denoise->hop) {
    if (isnan(df_process_frame(denoise->df, denoise->in + at, denoise->out))) return JNI_FALSE;
    memcpy(denoise->in + at, denoise->out, denoise->hop * sizeof(float));
  }
  (*env)->SetFloatArrayRegion(env, samples, 0, count, denoise->in);
  return JNI_TRUE;
}

JNIEXPORT void JNICALL
Java_dev_ciranda_capy_media_CapyDenoise_nativeFree(JNIEnv *env, jclass cls, jlong handle) {
  Denoise *denoise = (Denoise *)(intptr_t)handle;
  df_free(denoise->df);
  free(denoise->in);
  free(denoise->out);
  free(denoise);
}
