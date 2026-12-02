import requests
import mysql.connector
from datetime import datetime, timedelta

# 1. Configuracion de Ubidots

TOKEN = "OCULTO"
DEVICE_LABEL = "esp32-clave"

BASE_URL = (
    f"https://industrial.api.ubidots.com/api/v1.6/"
    f"devices/{DEVICE_LABEL}"
)

headers = {
    "X-Auth-Token": TOKEN
}

# 2. Conectar a MariaDB
conexion = mysql.connector.connect(
    host="PRIVADO",
    port=3307,
    user="PRIVADO",
    password="PRIVADO",
    database="nivex"
)

cursor = conexion.cursor()

try:

    # 3. Consultar la ultima fecha guardada
    cursor.execute("SELECT MAX(fecha) FROM lecturas")
    resultado = cursor.fetchone()
    ultima_fecha = resultado[0]
    if ultima_fecha is None:
        desde = datetime.now() - timedelta(hours=24)
    else:
        desde = ultima_fecha - timedelta(minutes=2)
    inicio = int(desde.timestamp() * 1000)
    print("Buscando lecturas desde:", desde)


    # 4. Descargar datos recientes de Ubidots
    def descargar_historial(variable):

        url = f"{BASE_URL}/{variable}/values/"
        parametros = {
            "page_size": 1000,
            "start": inicio
        }

        historial = {}
        while url:

            respuesta = requests.get(
                url,
                headers=headers,
                params=parametros,
                timeout=30
            )

            respuesta.raise_for_status()

            datos = respuesta.json()

            for registro in datos["results"]:

                timestamp = registro["timestamp"]
                valor = registro["value"]

                historial[timestamp] = valor

            url = datos.get("next")
            parametros = None

        return historial


    print("Descargando lecturas recientes...")

    historial_nivel = descargar_historial("nivel")
    historial_volumen = descargar_historial("volumen")

    print("Registros de nivel:", len(historial_nivel))
    print("Registros de volumen:", len(historial_volumen))


    # 5. Insertar las lecturas nuevas

    sql = """
    INSERT IGNORE INTO lecturas (nivel, volumen, fecha)
    VALUES (%s, %s, %s)
    """

    guardadas = 0
    sin_pareja = 0

    for timestamp in sorted(historial_nivel.keys()):

        if timestamp in historial_volumen:

            nivel = historial_nivel[timestamp]
            volumen = historial_volumen[timestamp]

            fecha = datetime.fromtimestamp(timestamp / 1000.0)

            cursor.execute(sql, (nivel, volumen, fecha))

            if cursor.rowcount > 0:
                guardadas += 1

        else:
            sin_pareja += 1


    # 6. Guardar los cambios

    conexion.commit()

    print("\nSINCRONIZACION TERMINADA")
    print("Nuevas lecturas guardadas:", guardadas)
    print("Lecturas sin pareja:", sin_pareja)


finally:

    cursor.close()
    conexion.close()
