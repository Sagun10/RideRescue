# RideRescue ESP32 Firmware (`RR-IMU-v1.0`)

Reference Arduino firmware for an **ESP32 DevKit v1** paired with an **MPU6050** IMU and **NEO-6M** GPS module. It outputs newline-delimited JSON packets directly compatible with RideRescue's Web Serial USB parser (`src/services/esp32Service.ts`) and optional HTTPS webhook (`functions/src/index.ts`).

## Wiring

| Module | ESP32 Pin |
| --- | --- |
| MPU6050 SDA | GPIO 21 |
| MPU6050 SCL | GPIO 22 |
| MPU6050 VCC / GND | 3.3V / GND |
| NEO-6M TX | GPIO 16 (UART2 RX) |
| NEO-6M RX | GPIO 17 (UART2 TX) |
| NEO-6M VCC / GND | 3.3V or 5V / GND |

## Setup

1. Install Arduino IDE libraries: **Adafruit MPU6050**, **Adafruit Unified Sensor**, **TinyGPSPlus**, **ArduinoJson**.
2. Copy `config.example.h` to `config.h` and set your `DEVICE_ID` (and optional Wi-Fi/webhook credentials if using cloud forwarding).
   - Never commit `config.h`.
3. Select **ESP32 Dev Module** and upload `riderescue_imu_gps.ino`.
4. Connect via USB to RideRescue (**Profile → Fall Sensor → Connect**) on a Chromium browser over HTTPS (`115200` baud).

## JSON Packet Schema

```json
{
  "deviceId": "RR-ESP32-1042",
  "accelX": 0.12,
  "accelY": -0.04,
  "accelZ": 0.98,
  "accelMagnitudeG": 0.99,
  "gyroX": 1.4,
  "gyroY": -0.8,
  "gyroZ": 0.2,
  "gyroPeakDps": 1.4,
  "tiltAngleDeg": 7.1,
  "accidentVerified": false,
  "lat": 12.9716,
  "lng": 77.5946
}
```
