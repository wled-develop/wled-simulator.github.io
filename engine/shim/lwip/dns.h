#pragma once
#include "Arduino.h"
typedef struct{union{struct{uint32_t addr;}ip4;}u_addr;uint8_t type;} ip_addr_t; typedef int8_t err_t; enum{ERR_OK=0,ERR_INPROGRESS=-5};
typedef void(*dns_found_callback)(const char*,const ip_addr_t*,void*);
inline err_t dns_gethostbyname(const char*,ip_addr_t*,dns_found_callback,void*){return -1;}
#define ip_2_ip4(x) (&(x)->u_addr.ip4)
