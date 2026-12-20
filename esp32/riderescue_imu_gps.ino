/*
 * RideRescue — ESP32 Fall Detection & GPS Firmware (Protocol: RR-IMU-v1.0)
 *
 * Sensors:
 *   - MPU6050 6-axis IMU over I2C (SDA=21, SCL=22)
 *   - NEO-6M GPS module over UART2 (RX=16, TX=17, 9600 baud)
 *
 * Transports:
 *   - USB Web Serial (115200 baud, newline-delimited JSON) — works directly with RideRescue web app
 *   - Optional HTTPS POST to Firebase Cloud Function (/ingestEsp32Telemetry) when ENABLE_CLOUD_WEBHOOK=true
 *
 * Required Arduino libraries:
 *   - Adafruit MPU6050
 *   - Adafruit Unified Sensor
 *   - TinyGPSPlus
 *   - ArduinoJson
 *
 * Setup:
 *   1. Copy config.example.h -> config.h and update DEVICE_ID / optional Wi-Fi & webhook URL.
 *   2. Flash to an ESP32 DevKit v1 board.
 */

#include <Arduino.h>
#include <Wire.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>
#include <TinyGPSPlus.h>
#include <ArduinoJson.h>
#include <math.h>

#if __has_include("config.h")
  #include "config.h"
#else
  #include "config.example.h"
#endif

Adafruit_MPU6050 mpu;
TinyGPSPlus gps;
HardwareSerial gpsSerial(2);

unsigned long lastEmitMs = 0;
unsigned long impactDetectedMs = 0;
bool candidateFallActive = false;

static float computeTiltAngleDeg(float axG, float ayG, float azG) {
  float denom = sqrtf(axG * axG + ayG * ayG + azG * azG);
  if (denom < 0.001f) return 0.0f;
  float cosAngle = fabsf(azG) / denom;
  if (cosAngle > 1.0f) cosAngle = 1.0f;
  return acosf(cosAngle) * (180.0f / PI);
}

static void postWebhookIfEnabled(const String& jsonLine) {
#if ENABLE_CLOUD_WEBHOOK
  if (WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  http.begin(TELEMETRY_WEBHOOK_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + TELEMETRY_BEARER_TOKEN);
  http.POST(jsonLine);
  http.end();
#else
  (void)jsonLine;
#endif
}

void setup() {
  Serial.begin(SERIAL_BAUD);
  delay(200);

  Wire.begin(MPU6050_SDA_PIN, MPU6050_SCL_PIN);
  if (!mpu.begin()) {
    Serial.println("{\"error\":\"MPU6050 initialization failed\"}");
    while (true) {
      delay(1000);
    }
  }

  mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
  mpu.setGyroRange(MPU6050_RANGE_500_DEG);
  mpu.setFilterBandwidth(MPU6050_BAND_21_HZ);

  gpsSerial.begin(GPS_BAUD, SERIAL_8N1, GPS_RX_PIN, GPS_TX_PIN);

#if ENABLE_CLOUD_WEBHOOK
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long startWait = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startWait < 10000) {
    delay(250);
  }
#endif
}

void loop() {
  while (gpsSerial.available() > 0) {
    gps.encode(gpsSerial.read());
  }

  unsigned long now = millis();
  if (now - lastEmitMs < 200) {
    return;
  }
  lastEmitMs = now;

  sensors_event_t accel, gyro, temp;
  mpu.getEvent(&accel, &gyro, &temp);

  const float G = 9.80665f;
  const float RAD_TO_DPS = 57.2957795f;

  float axG = accel.acceleration.x / G;
  float ayG = accel.acceleration.y / G;
  float azG = accel.acceleration.z / G;
  float gxDps = gyro.gyro.x * RAD_TO_DPS;
  float gyDps = gyro.gyro.y * RAD_TO_DPS;
  float gzDps = gyro.gyro.z * RAD_TO_DPS;

  float accelMagG = sqrtf(axG * axG + ayG * ayG + azG * azG);
  float gyroPeakDps = fmaxf(fabsf(gxDps), fmaxf(fabsf(gyDps), fabsf(gzDps)));
  float tiltDeg = computeTiltAngleDeg(axG, ayG, azG);

  // Multi-factor fall verification (impact spike + rotation + sustained tilt stillness)
  bool spikeHit = (accelMagG >= FALL_ACCEL_G_THRESHOLD) && (gyroPeakDps >= FALL_GYRO_DPS_THRESHOLD);
  if (spikeHit && !candidateFallActive) {
    candidateFallActive = true;
    impactDetectedMs = now;
  }

  bool accidentVerified = false;
  if (candidateFallActive) {
    if (tiltDeg >= FALL_TILT_DEG_THRESHOLD && (now - impactDetectedMs) >= STILLNESS_WINDOW_MS) {
      accidentVerified = true;
      candidateFallActive = false;
    } else if (tiltDeg < 25.0f && (now - impactDetectedMs) >= 1500) {
      // Bike uprighted / motion resumed — cancel candidate spike
      candidateFallActive = false;
    }
  }

  StaticJsonDocument<384> doc;
  doc["deviceId"] = DEVICE_ID;
  doc["accelX"] = roundf(axG * 100.0f) / 100.0f;
  doc["accelY"] = roundf(ayG * 100.0f) / 100.0f;
  doc["accelZ"] = roundf(azG * 100.0f) / 100.0f;
  doc["accelMagnitudeG"] = roundf(accelMagG * 100.0f) / 100.0f;
  doc["gyroX"] = roundf(gxDps * 10.0f) / 10.0f;
  doc["gyroY"] = roundf(gyDps * 10.0f) / 10.0f;
  doc["gyroZ"] = roundf(gzDps * 10.0f) / 10.0f;
  doc["gyroPeakDps"] = roundf(gyroPeakDps * 10.0f) / 10.0f;
  doc["tiltAngleDeg"] = roundf(tiltDeg * 10.0f) / 10.0f;
  doc["accidentVerified"] = accidentVerified;

  if (gps.location.isValid()) {
    doc["lat"] = gps.location.lat();
    doc["lng"] = gps.location.lng();
  } else {
    doc["lat"] = nullptr;
    doc["lng"] = nullptr;
  }

  String jsonLine;
  serializeJson(doc, jsonLine);
  Serial.println(jsonLine);

  if (accidentVerified) {
    postWebhookIfEnabled(jsonLine);
  }
}
