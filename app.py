from flask import Flask, jsonify, request, send_from_directory
import mysql.connector
from datetime import datetime
import os

app = Flask(__name__)

CARPETA = os.path.dirname(os.path.abspath(__file__))

# 1. Conectar con MariaDB
def conectar():
    return mysql.connector.connect(
        host="localhost",
        port=3307,
        user="PRIVADO",
        password="PRIVADO",
        database="nivex"
    )

# 2. Mostrar la interfaz
@app.route("/")
def inicio():
    return send_from_directory(CARPETA, "index.html")

# 3. Permitir que el navegador cargue CSS, JS e imágenes
@app.route("/<path:archivo>")
def archivos(archivo):
    return send_from_directory(CARPETA, archivo)

# 4. Consultar los dispositivos
@app.route("/api/devices")
def obtener_dispositivos():
    conexion = conectar()
    cursor = conexion.cursor(dictionary=True)

    cursor.execute("""
        SELECT MAX(fecha) AS ultima_conexion
        FROM lecturas
    """)
    resultado = cursor.fetchone()
    cursor.close()
    conexion.close()
    ultima = resultado["ultima_conexion"]
    dispositivo = {
        "id": "esp32-clave",
        "nombre": "Garrafón NIVEX",
        "tipo": "garrafon",
        "altura_cm": 38,
        "capacidad_l": 6,
        "umbral_pct": 20,
        "en_linea": False,
        "ultima_conexion": ultima.isoformat() if ultima else None
    }
    return jsonify([dispositivo])

# 5. Consultar el historial de mediciones
@app.route("/api/devices/<device_id>/readings")
def obtener_lecturas(device_id):

    if device_id != "esp32-clave":
        return jsonify([])

    desde = request.args.get("desde")
    hasta = request.args.get("hasta")

    conexion = conectar()
    cursor = conexion.cursor(dictionary=True)

    sql = """
        SELECT idgeneral, nivel, volumen, fecha
        FROM lecturas
        WHERE 1=1
    """

    parametros = []

    if desde:
        sql += " AND fecha >= %s"
        parametros.append(datetime.fromisoformat(
            desde.replace("Z", "+00:00")
        ).astimezone().replace(tzinfo=None))

    if hasta:
        sql += " AND fecha <= %s"
        parametros.append(datetime.fromisoformat(
            hasta.replace("Z", "+00:00")
        ).astimezone().replace(tzinfo=None))

    sql += " ORDER BY fecha ASC"

    cursor.execute(sql, parametros)
    resultados = cursor.fetchall()

    lecturas = []

    for registro in resultados:
        lecturas.append({
            "id": registro["idgeneral"],
            "fecha": registro["fecha"].isoformat(),
            "distancia_cm": float(registro["nivel"]),
            "litros": float(registro["volumen"])
        })

    cursor.close()
    conexion.close()

    return jsonify(lecturas)


# 6. Consultar la última medición
@app.route("/api/devices/<device_id>/readings/latest")
def obtener_ultima_lectura(device_id):

    if device_id != "esp32-clave":
        return jsonify(None)

    conexion = conectar()
    cursor = conexion.cursor(dictionary=True)

    cursor.execute("""
        SELECT idgeneral, nivel, volumen, fecha
        FROM lecturas
        ORDER BY fecha DESC
        LIMIT 1
    """)

    registro = cursor.fetchone()

    cursor.close()
    conexion.close()

    if registro is None:
        return jsonify(None)

    return jsonify({
        "id": registro["idgeneral"],
        "fecha": registro["fecha"].isoformat(),
        "distancia_cm": float(registro["nivel"]),
        "litros": float(registro["volumen"])
    })


# 7. Datos iniciales para las otras secciones
@app.route("/api/alerts")
def obtener_alertas():
    return jsonify([])


@app.route("/api/suggestions")
def obtener_sugerencias():
    return jsonify([])


@app.route("/api/preferences")
def obtener_preferencias():
    return jsonify({
        "push": False,
        "sugerencias_ia": True,
        "resumen_correo": False
    })


# 8. Iniciar el servidor
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5001, debug=False)
