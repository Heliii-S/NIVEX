#!/bin/bash

# Ir a la carpeta de NIVEX
cd "$HOME/Downloads/nivex-app"

# Iniciar sincronizacion automatica cada 30 segundos
(
    while true
    do
        echo "Iniciando sincronizacion con Ubidots..."
        /usr/local/bin/python3 "$HOME/Downloads/sincronizar.py"

        echo "Proxima sincronizacion en 30 segundos..."
        sleep 30
    done
) &

SYNC_PID=$!

# Si Flask se cierra, detener tambien la sincronizacion
trap 'kill "$SYNC_PID" 2>/dev/null' EXIT

# Iniciar Flask
echo "Iniciando NIVEX..."
/usr/local/bin/python3 app.py

