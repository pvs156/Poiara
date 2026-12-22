#pragma once
#include "arduino_host.h"
struct FakeMdns { bool begin(const char* host) { printf("mdns %s\n", host); return true; } };
static FakeMdns MDNS;
