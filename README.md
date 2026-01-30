# bot-helper-lol

## Objetivo

Este proyecto existe para aprender NestJS/Node y entender cómo funciona el
lockfile del cliente de League of Legends. La idea es simple: levantar una API
local que pueda leer datos en tiempo real del cliente y exponerlos de forma
limpia para pruebas y depuración.

## ¿Qué hace?

- Lee el lockfile del cliente de LoL (local) para obtener el puerto y la clave.
- Se conecta a la API local del cliente (LCU).
- Expone endpoints para ver champ select y otros datos básicos.
- Muestra cambios en consola cuando cambia el campeón o la fase.

## Requisitos

- El cliente de League debe estar abierto en el mismo PC.
- Tener acceso al lockfile.

## Configuración

Crea un `.env` local (no se sube a GitHub):

```env
LCU_LOCKFILE_PATH=D:\Riot Games\League of Legends\lockfile
LCU_POLL_MS=2000
LCU_CHAMP_POLL_MS=2000
LCU_LOG=true
LCU_DDRAGON_LOCALE=es_MX
```

Notas:
- El lockfile contiene credenciales dinámicas, nunca lo subas al repo.
- Usa `.env.example` como plantilla.

## Ejecutar

```bash
npm install
npm run start:dev
```

## Endpoints disponibles

- `GET /lcu/status` → estado de conexión a la LCU
- `GET /lcu/champ-select` → payload completo de champ select
- `GET /lcu/champ-select/summary` → resumen limpio (campeón, spells, fase)
- `GET /lcu/gameflow-phase` → fase actual del juego
- `GET /lcu/current-summoner` → información del invocador actual

## Watcher en consola

Con `LCU_LOG=true` se imprime en consola cuando cambia el campeón o la fase.
Usa watcher de archivo + polling cada 2s como respaldo.


## Fin

No es un proyecto muy grande, pero sirve para aprender un poco de NestJS/Node =)
