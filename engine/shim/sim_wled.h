// Replaces wled.h: defining WLED_H turns the original into a no-op. WLED sources stay untouched.
#pragma once
#define WLED_H
#define VERSION 2612240
#include "Arduino.h"
#include <sys/types.h>
#ifndef __time_t_defined
#define __time_t_defined
#endif
#define ESP_IDF_VERSION_VAL(a,b,c) ((a)*65536+(b)*256+(c))
#define ESP_IDF_VERSION ESP_IDF_VERSION_VAL(4,4,8)
#define M_TWOPI TWO_PI
#define pdFALSE 0
class AsyncWebServerRequest; class AsyncWebSocket; class AsyncWebSocketClient; class AsyncClient; enum AwsEventType{};
#define ASYNC_JSON_H_
#define asyncDNS_h
#define WLED_NODESTRUCT_H
#define ARDUINO_ARCH_ESP32
#define ESP32
#define ARDUINO 10812
// no BOARD_HAS_PSRAM: limits as on the usual ESP32 without extra memory (32 segments, 64 kB effect data)
#define LEDC_CHANNEL_MAX 8
#define LEDC_SPEED_MODE_MAX 2
#define WLED_DISABLE_ALEXA
#define WLED_DISABLE_MQTT
#define WLED_DISABLE_ESPNOW
#define WLED_DISABLE_INFRARED
#define WLED_DISABLE_HUESYNC
#define ARDUINOJSON_ENABLE_ARDUINO_STRING 0
#define ARDUINOJSON_ENABLE_ARDUINO_STREAM 0
#define ARDUINOJSON_ENABLE_ARDUINO_PRINT 0
#define ARDUINOJSON_ENABLE_PROGMEM 0
#define ARDUINOJSON_ENABLE_STD_STRING 1
#define WLED_O2_ATTR
#define IRAM_ATTR_YN
#define DEBUG_PRINT(x)
#define DEBUG_PRINTLN(x)
#define DEBUG_PRINTF(x...)
#define DEBUG_PRINTF_P(x...)
#define DEBUGFX_PRINT(x)
#define DEBUGFX_PRINTLN(x)
#define DEBUGFX_PRINTF(x...)
#define DEBUGFX_PRINTF_P(x...)
struct e131_packet_t; class WiFiUDP{public:int parsePacket(){return 0;} void flush(){} void clear(){}}; typedef int WiFiEvent_t;
class File { public: operator bool()const{return false;} int read(){return -1;} size_t read(uint8_t*,size_t){return 0;} int available(){return 0;} bool seek(size_t){return false;} bool seek(size_t,int){return false;} size_t position(){return 0;} size_t size(){return 0;} void close(){} bool find(const char*){return false;} int peek(){return -1;} size_t readBytes(char*,size_t){return 0;} size_t readBytesUntil(char,char*,size_t){return 0;} size_t write(const uint8_t*,size_t){return 0;} size_t write(uint8_t){return 0;} const char*name(){return "";} File openNextFile(){return File();} bool isDirectory(){return false;} };
enum {SeekSet,SeekCur,SeekEnd};
struct SimFS{ bool exists(const char*){return false;} bool exists(const String&){return false;} File open(const char*,const char* =""){return File();} File open(const String&,const char* =""){return File();} bool rename(const char*,const char*){return false;} bool remove(const char*){return false;} };
extern SimFS WLED_FS;
#include "src/dependencies/json/ArduinoJson-v6.h"
#include "src/dependencies/time/TimeLib.h"
#include "const.h"
#include "colors.h"
extern "C" uint32_t sim_rand32();
#define WDEV_RND_REG 0
#define REG_READ(x) sim_rand32()
#include "fcn_declare.h"
#include "pin_manager.h"
#include "bus_manager.h"
#include "FX.h"
extern SimFS WLED_FS;
extern JsonDocument *pDoc; // JSON buffer for files; there is no file system in the simulator

#include "src/dependencies/toki/Toki.h"
struct SimWiFi{ template<class...A> int scanNetworks(A...){return 0;} void scanDelete(){} void softAPdisconnect(bool){} int scanComplete(){return 0;} }; static SimWiFi WiFi;
struct WLED{ static WLED& instance(){static WLED w;return w;} void reset(){} void initAP(){} }; struct SimDNS{void stop(){}}; static SimDNS dnsServer;
#define WIFI_SCAN_RUNNING -1
#define MDNS_NAME "wled-sim"

// Same macros as wled.h: defined once in globals.cpp, declared everywhere else.
#ifdef SIM_DEFINE_GLOBALS
#define WLED_GLOBAL
#define _INIT(x) = x
#define UNPACK(...) __VA_ARGS__
#define _INIT_N(x) UNPACK x
#else
#define WLED_GLOBAL extern
#define _INIT(x)
#define _INIT_N(x)
#endif
#include "generated/globals.h"
