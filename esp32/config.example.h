#pragma once

// Copy this file to config.h before flashing (do NOT commit config.h with real credentials).

// Unique unit identifier matched to Rider profile deviceId in RideRescue
#define DEVICE_ID "RR-ESP32-1042"

// Hardware pin assignments
#define MPU6050_SDA_PIN 21
#define MPU6050_SCL_PIN 22
#define GPS_RX_PIN 16
#define GPS_TX_PIN 17
#define GPS_BAUD 9600
#define SERIAL_BAUD 115200

// Multi-factor fall detection thresholds (mirrors src/services/esp32Service.ts)
#define FALL_ACCEL_G_THRESHOLD 3.2f
#define FALL_GYRO_DPS_THRESHOLD 240.0f
#define FALL_TILT_DEG_THRESHOLD 55.0f
#define STILLNESS_WINDOW_MS 3000

// Optional Wi-Fi + Cloud Function HTTPS telemetry webhook
#define ENABLE_CLOUD_WEBHOOK false
#define WIFI_SSID "YOUR_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"
#define TELEMETRY_WEBHOOK_URL "https://YOUR_REGION-YOUR_PROJECT_ID.cloudfunctions.net/ingestEsp32Telemetry"
#define TELEMETRY_BEARER_TOKEN "YOUR_DEVICE_WEBHOOK_TOKEN"
