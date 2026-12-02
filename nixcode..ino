#include "UbidotsEsp32Mqtt.h"

// ----------------------------------------------------
// Credenciales y configuración de Ubidots
// ----------------------------------------------------
const char *UBIDOTS_TOKEN = oculto;
const char *WIFI_SSID = oculto;      
const char *WIFI_PASS = oculto;     
const char *DEVICE_LABEL = "ESP32-clave";

// Variables en Ubidots (se crearán automáticamente)
const char *VAR_NIVEL = "nivel";
const char *VAR_VOLUMEN = "volumen";
const char *VAR_PORCENTAJE = "porcentaje";

const int PUBLISH_FREQUENCY = 5000; // Enviar datos cada 5 segundos
unsigned long timer;

Ubidots ubidots(UBIDOTS_TOKEN);

// ----------------------------------------------------
// Configuración del Sensor Ultrasónico JSN-SR04T
// ----------------------------------------------------
const uint8_t PIN_TRIGGER = 2;
const uint8_t PIN_ECHO = 4;

// Parámetros físicos de la cisterna (en centímetros)
const float DISTANCIA_VACIO = 35.0;
const float DISTANCIA_LLENO = 3.0;
const float CAPACIDAD_CM = DISTANCIA_VACIO - DISTANCIA_LLENO; // 90 cm de capacidad útil
const float RADIO_CISTERNA = 8.5; 

// Variables globales calculadas durante el setup
float velocidadSonidoCmUs;
float litrosPorCm;

// Estado actual del tanque
float nivelAguaCm = 0;
float porcentajeLlenado = 0;
float volumenLitros = 0;

// ----------------------------------------------------
// Funciones
// ----------------------------------------------------

// Función requerida por Ubidots MQTT para recibir mensajes (no la borres)
void callback(char *topic, byte *payload, unsigned int length) {
  Serial.print("Mensaje recibido [");
  Serial.print(topic);
  Serial.print("] ");
  for (int i = 0; i < length; i++) {
    Serial.print((char)payload[i]);
  }
  Serial.println();
}

void inicializarParametrosConstantes() {
    // Velocidad del sonido a 20°C (331 m/s + 0.6 * Temp) convertida a cm/us
    float tempPromedio = 20.0;
    float velocidadSonidoMs = 331.0 + (0.6 * tempPromedio);
    velocidadSonidoCmUs = (velocidadSonidoMs * 100.0) / 1000000.0;

    // Factor de conversión: Área = PI * r^2. 1000 cm^3 = 1 Litro.
    float areaSuperficialCm2 = PI * pow(RADIO_CISTERNA, 2);
    litrosPorCm = areaSuperficialCm2 / 1000.0; 
}

void procesarLecturaSensor() {
    // Generar pulso ultrasónico de 20 microsegundos
    digitalWrite(PIN_TRIGGER, HIGH);
    delayMicroseconds(20);
    digitalWrite(PIN_TRIGGER, LOW);

    // Leer el eco con un timeout preventivo de 30ms para evitar bloqueos
    long duracionMicrosegundos = pulseIn(PIN_ECHO, HIGH, 30000);

    // Manejo de errores de lectura del sensor (0 o valores anómalos)
    if (duracionMicrosegundos == 0) {
        nivelAguaCm = -1;
        porcentajeLlenado = 0;
        volumenLitros = 0;
        return;
    }

    // Calcular distancia (ida y vuelta / 2)
    float distanciaAlAgua = (duracionMicrosegundos / 2.0) * velocidadSonidoCmUs;

    // Calcular altura del agua desde el fondo
    nivelAguaCm = DISTANCIA_VACIO - distanciaAlAgua;

    // Clamping de valores para evitar lecturas fuera del límite físico
    if (nivelAguaCm < 0) nivelAguaCm = 0;
    if (nivelAguaCm > CAPACIDAD_CM) nivelAguaCm = CAPACIDAD_CM;

    porcentajeLlenado = (nivelAguaCm / CAPACIDAD_CM) * 100.0;
    volumenLitros = nivelAguaCm * litrosPorCm;
}

void setup() {
    Serial.begin(115200);
    
    pinMode(PIN_TRIGGER, OUTPUT);
    pinMode(PIN_ECHO, INPUT);
    digitalWrite(PIN_TRIGGER, LOW);

    inicializarParametrosConstantes();

    // Conexión a WiFi y configuración de Ubidots
    ubidots.connectToWifi(WIFI_SSID, WIFI_PASS);
    ubidots.setCallback(callback);
    ubidots.setup();
    ubidots.reconnect();
    
    timer = millis();
}

void loop() {
    // Mantener la conexión MQTT activa
    if (!ubidots.connected()) {
        ubidots.reconnect();
    }

    // Ciclo de medición y envío cada 5 segundos
    if (millis() - timer > PUBLISH_FREQUENCY) {
        procesarLecturaSensor();

        // Evitar enviar datos erróneos si el sensor falló (lectura 0)
        if (nivelAguaCm != -1) {
            // Añadir las variables a Ubidots
            ubidots.add(VAR_NIVEL, nivelAguaCm);
            ubidots.add(VAR_VOLUMEN, volumenLitros);
            ubidots.add(VAR_PORCENTAJE, porcentajeLlenado);
            
            // Publicar al dispositivo ESP32-clave
            ubidots.publish(DEVICE_LABEL);

            // Imprimir en monitor serial
            Serial.println("Datos enviados a Ubidots:");
            Serial.println("Nivel (cm): " + String(nivelAguaCm));
            Serial.println("Volumen (L): " + String(volumenLitros));
            Serial.println("Porcentaje (%): " + String(porcentajeLlenado));
            Serial.println("-------------------------");
        } else {
            Serial.println("Error en lectura del sensor. No se envió a Ubidots.");
        }

        timer = millis();
    }
    
    // Función vital para que Ubidots procese la conexión en segundo plano
    ubidots.loop();
}
