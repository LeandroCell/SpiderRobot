#pragma once
#include <cstdio>
#include <cstdlib>
#define CHECK(condition) \
  do { if (!(condition)) { std::printf("FEHLER %s:%d  %s\n", __FILE__, __LINE__, #condition); std::exit(1); } } while (0)
