# Oen Bank

Proyecto intermodular CFGS Desarrollo de Aplicaciones Web (DAW). 
UNIR 2026/2027


## Spring

En la carpeta raiz:

```sh
cd backend
mvn spring-boot:run
```

El backend usa H2 en memoria para desarrollo. Para conectar PostgreSQL, configura
`SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME` y `SPRING_DATASOURCE_PASSWORD`.
Al desplegar, configura también `SESSION_COOKIE_SECURE=true` y define
`APP_BOOTSTRAP_ADMIN_USERNAME` y `APP_BOOTSTRAP_ADMIN_PASSWORD` para crear el primer
administrador. Las contraseñas se almacenan como hashes BCrypt.

La API de usuarios (`/api/users`) permite listar, consultar, crear, actualizar y
eliminar usuarios; requiere una sesión de administrador. Las respuestas nunca
incluyen contraseñas ni sus hashes.

## Angular app

En la carpeta raiz:

```sh
cd frontend/login
npm install
npm start
```

<http://localhost:4200>.
El servidor Angular reenvía `/api` a `http://localhost:8080`.
