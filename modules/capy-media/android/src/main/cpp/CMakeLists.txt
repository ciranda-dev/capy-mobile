cmake_minimum_required(VERSION 3.22)
project(capydenoise C)

# libDF from scripts/deepfilternet.sh, for the ABIs it was built for; packaged as an imported library
set(DF ${CMAKE_CURRENT_SOURCE_DIR}/../libdf/${ANDROID_ABI}/libdf.so)
if(EXISTS ${DF})
  add_library(df SHARED IMPORTED)
  set_target_properties(df PROPERTIES IMPORTED_LOCATION ${DF})
  add_library(capydenoise SHARED capydenoise.c)
  target_link_libraries(capydenoise df)
endif()
