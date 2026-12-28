#pragma once
#include <cstring>
#include <cstdio>
#include <cstdint>
#include <strings.h>
#define PROGMEM
#define PGM_P const char*
#define PSTR(s) (s)
#define F(s) (s)
#define FPSTR(s) (s)
typedef const char __FlashStringHelper;
#define pgm_read_byte(p) (*(const uint8_t*)(p))
#define pgm_read_byte_near(p) (*(const uint8_t*)(p))
#define pgm_read_word(p) (*(const uint16_t*)(p))
#define pgm_read_word_near(p) (*(const uint16_t*)(p))
#define pgm_read_dword(p) (*(const uint32_t*)(p))
#define pgm_read_dword_near(p) (*(const uint32_t*)(p))
#define pgm_read_ptr(p) (*(void* const*)(p))
#define memcpy_P memcpy
#define strcpy_P strcpy
#define strncpy_P strncpy
#define strcmp_P strcmp
#define strncmp_P strncmp
#define strlen_P strlen
#define strstr_P strstr
#define strchr_P strchr
#define strcat_P strcat
#define sprintf_P sprintf
#define snprintf_P snprintf
#define strcasecmp_P strcasecmp
