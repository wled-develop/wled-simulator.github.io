#pragma once
#include <cstdint>
#include <cstddef>
#include <cstring>
#include <cstdlib>
#include <cstdio>
#include <cmath>
#include <ctime>
#include <string>
#include <algorithm>
#include <vector>
#include <memory>
#include <atomic>
#include "pgmspace.h"
typedef uint8_t byte;
struct word { uint16_t v; word(uint8_t h,uint8_t l):v((h<<8)|l){} word(uint16_t x):v(x){} operator uint16_t()const{return v;} }; inline uint16_t makeWord(uint16_t w){return w;} inline uint16_t makeWord(uint8_t h,uint8_t l){return (h<<8)|l;}
typedef bool boolean;
#define IRAM_ATTR
#define DRAM_ATTR
#ifndef PI
#define PI 3.1415926535897932384626433832795
#define HALF_PI 1.5707963267948966192313216916398
#define TWO_PI 6.283185307179586476925286766559
#endif
#define DEG_TO_RAD 0.017453292519943295769236907684886
#define RAD_TO_DEG 57.295779513082320876798154814105
#define constrain(a,l,h) ((a)<(l)?(l):((a)>(h)?(h):(a)))
#define radians(d) ((d)*DEG_TO_RAD)
#define bitRead(v,b) (((v)>>(b))&1)
#define bitSet(v,b) ((v)|=(1UL<<(b)))
#define bitClear(v,b) ((v)&=~(1UL<<(b)))
#define bitWrite(v,b,x) ((x)?bitSet(v,b):bitClear(v,b))
#define lowByte(w) ((uint8_t)((w)&0xff))
#define highByte(w) ((uint8_t)((w)>>8))
using std::min; using std::max; using std::swap; using std::abs; using std::isnan; using std::isinf;
extern "C" { uint32_t sim_millis(); }
inline unsigned long millis(){ return sim_millis(); }
inline unsigned long micros(){ return sim_millis()*1000UL; }
inline void delay(uint32_t){} inline void yield(){} inline void delayMicroseconds(uint32_t){}
inline long map(long x,long a,long b,long c,long d){ long r=b-a; if(!r) return -1; return (x-a)*(d-c)/r+c; }
class String : public std::string { public:
  using std::string::string; String(){} String(const std::string&s):std::string(s){} String(const char*s):std::string(s?s:""){}
  explicit String(int v):std::string(std::to_string(v)){} explicit String(unsigned v):std::string(std::to_string(v)){}
  int indexOf(const char*s,size_t f=0)const{auto p=find(s,f);return p==npos?-1:(int)p;} int indexOf(char c,size_t f=0)const{auto p=find(c,f);return p==npos?-1:(int)p;}
  int indexOf(const String&s,size_t f=0)const{return indexOf(s.c_str(),f);}
  String substring(size_t a,size_t b=npos)const{return a>size()?String():String(substr(a,b==npos?npos:b-a));}
  long toInt()const{return atol(c_str());} bool equals(const char*s)const{return *this==s;} bool startsWith(const char*s)const{return rfind(s,0)==0;}
  bool endsWith(const char*s)const{size_t n=strlen(s);return size()>=n&&compare(size()-n,n,s)==0;}
  char charAt(size_t i)const{return i<size()?(*this)[i]:0;}
  bool isEmpty()const{return empty();} void replace(const char*a,const char*b){size_t p=0;while((p=find(a,p))!=npos){std::string::replace(p,strlen(a),b);p+=strlen(b);}}
  bool concat(const char*s){append(s);return true;} bool concat(char c){push_back(c);return true;} unsigned char reserve_(size_t){return 1;}
};
class Print { public: virtual ~Print(){} virtual size_t write(uint8_t){return 1;} virtual size_t write(const uint8_t*b,size_t n){return n;}
  template<class T> size_t print(const T&){return 0;} template<class T> size_t println(const T&){return 0;} size_t println(){return 0;}
  template<class...A> size_t printf(A...){return 0;} template<class...A> size_t printf_P(A...){return 0;} };
class Stream : public Print { public: virtual int available(){return 0;} virtual int read(){return -1;} virtual int peek(){return -1;} };
static Print Serial;
class IPAddress { uint32_t v=0; public: IPAddress(){} IPAddress(uint32_t a):v(a){} IPAddress(int a,int b,int c,int d):v(a|b<<8|c<<16|d<<24){} operator uint32_t()const{return v;} uint8_t operator[](int i)const{return v>>(8*i);} };
#define MALLOC_CAP_INTERNAL 1
#define MALLOC_CAP_8BIT 2
#define MALLOC_CAP_SPIRAM 4
#define MALLOC_CAP_32BIT 8
#define MALLOC_CAP_DEFAULT 16
#define MALLOC_CAP_RTCRAM 32
inline void heap_caps_free(void*p){free(p);} inline void*heap_caps_malloc(size_t n,uint32_t){return malloc(n);} inline void*heap_caps_calloc(size_t a,size_t b,uint32_t){return calloc(a,b);}
inline void*heap_caps_realloc(void*p,size_t n,uint32_t){return realloc(p,n);} inline size_t heap_caps_get_free_size(uint32_t){return 4u<<20;} inline size_t heap_caps_get_largest_free_block(uint32_t){return 4u<<20;}
template<class...A> void*heap_caps_malloc_prefer(size_t n,size_t,A...){return malloc(n);} template<class...A> void*heap_caps_calloc_prefer(size_t a,size_t b,size_t,A...){return calloc(a,b);} template<class...A> void*heap_caps_realloc_prefer(void*p,size_t n,size_t,A...){return realloc(p,n);}
inline bool psramFound(){return true;} inline bool esp_ptr_external_ram(const void*){return false;}
struct EspClass{ uint32_t getFreeHeap(){return 4u<<20;} void restart(){} uint32_t getPsramSize(){return 4u<<20;} uint32_t getFreePsram(){return 4u<<20;} uint32_t getHeapSize(){return 4u<<20;} }; static EspClass ESP;
typedef void* SemaphoreHandle_t; typedef void* TaskHandle_t;
#define portMAX_DELAY 0xffffffffu
#define pdTRUE 1
#define pdMS_TO_TICKS(x) (x)
#define portTICK_PERIOD_MS 1
inline int xSemaphoreTakeRecursive(SemaphoreHandle_t,uint32_t){return 1;} inline int xSemaphoreGiveRecursive(SemaphoreHandle_t){return 1;}
