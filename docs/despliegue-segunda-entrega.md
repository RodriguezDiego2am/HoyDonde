# Despliegue para la segunda entrega: backups y auditoría

Paso a paso para dejar andando contra el proyecto real (`hoydonde-f5a05`) lo que se agregó en la rama
`claude/magical-cerf-cqc9yx`: backup manual y automático desde la app, y auditoría ampliada con filtros.

Todos los comandos se corren **en tu PC o en la notebook**, desde la raíz del repo, salvo que se indique otra
cosa. Nada de esto se ejecutó todavía contra Firebase real.

> **Importante:** restaurar una copia pisa los datos reales de producción. En la clase mostrá crear,
> programar, ver el historial y la auditoría; si querés mostrar una restauración, hacela solo sobre datos de
> prueba que no te importe perder.

---

## 0. Antes de empezar

- [ ] .NET 8 SDK, Node 20+ y Java 17 instalados (los mismos que ya usás).
- [ ] [Google Cloud CLI](https://cloud.google.com/sdk/docs/install) instalado y logueado con la cuenta dueña
      del proyecto:

  ```bash
  gcloud auth login
  gcloud config set project hoydonde-f5a05
  ```

- [ ] `HoyDonde.API/firebase-service-account.json` presente en la máquina (nunca se commitea).
- [ ] El código de la rama nueva:

  ```bash
  git fetch origin claude/magical-cerf-cqc9yx
  git checkout claude/magical-cerf-cqc9yx
  ```

- [ ] **Plan Blaze (facturación) activo en Firebase.** Las exportaciones/importaciones administradas de
      Firestore y Cloud Run lo exigen. En la consola de Firebase: ⚙ → Uso y facturación → Detalles y
      configuración del plan. Conviene poner una alerta de presupuesto.

---

## 1. Habilitar las APIs de Google Cloud (una sola vez)

```bash
gcloud services enable firestore.googleapis.com storage.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
```

---

## 2. Bucket para las copias

La API guarda cada copia en un bucket de Cloud Storage (`FirestoreBackups:BucketName`). Hoy el valor por defecto
es `hoydonde-f5a05.appspot.com`, pero los proyectos Firebase nuevos ya no crean ese bucket. Primero mirá cuáles
existen:

```bash
gcloud storage buckets list --format="value(name,location)"
```

Lo más prolijo es usar un **bucket dedicado** a las copias, en la misma región que la base de Firestore:

```bash
gcloud firestore databases describe --database="(default)" --format="value(locationId)"
```

```bash
gcloud storage buckets create gs://hoydonde-f5a05-backups --location=<REGION_DE_FIRESTORE> --uniform-bucket-level-access
```

Si creás el bucket dedicado, decile a la API que lo use. Para correrla en tu máquina, cambiá
`HoyDonde.API/appsettings.json`:

```json
"FirestoreBackups": {
  "BucketName": "hoydonde-f5a05-backups"
}
```

En Cloud Run va como variable de entorno (paso 6).

---

## 3. Permisos de la cuenta de servicio local

Cuando la API corre en tu máquina usa la cuenta de servicio de `firebase-service-account.json` (el campo
`client_email` del archivo, del estilo `firebase-adminsdk-xxxxx@hoydonde-f5a05.iam.gserviceaccount.com`). Esa
cuenta necesita poder exportar/importar Firestore y escribir en el bucket:

```bash
export LOCAL_SA="firebase-adminsdk-xxxxx@hoydonde-f5a05.iam.gserviceaccount.com"
```

```bash
gcloud projects add-iam-policy-binding hoydonde-f5a05 --member="serviceAccount:$LOCAL_SA" --role="roles/datastore.importExportAdmin"
```

```bash
gcloud storage buckets add-iam-policy-binding gs://hoydonde-f5a05-backups --member="serviceAccount:$LOCAL_SA" --role="roles/storage.objectAdmin"
```

(Si usás otro bucket, reemplazá el nombre.)

---

## 4. Preparar Firestore real (una sola vez)

### 4.1. Crear las acciones que faltan

Cada comando crea **solo** la acción en el catálogo; ninguno se la asigna a un rol ni toca usuarios. Son
idempotentes: correrlos de nuevo no rompe nada.

```bash
dotnet run --project HoyDonde.API -- seed-backup-action
```

Si todavía no lo corriste para la recuperación de contraseña asistida:

```bash
dotnet run --project HoyDonde.API -- seed-password-reset-action
```

### 4.2. Asignárselas al Administrador desde la app

Esto se hace **desde la aplicación**, no desde la consola:

1. Entrá con la cuenta Administrador → **Panel → Roles → ADMINISTRADOR**.
2. Asigná `BACKUP_ADMINISTRAR` (y `USUARIO_RESTABLECER_PASSWORD` si faltaba).
3. **Perfil → Actualizar permisos** (o cerrá sesión y volvé a entrar).
4. Tiene que aparecer **Backups** en el Panel de administración.

Esa asignación queda registrada en la auditoría (`ROL_ASIGNAR_ACCION`), lo que sirve también para la demo.

### 4.3. Índice del reporte de ventas

El índice `compras: OrganizadorPersonaId + FechaCompra` del reporte de ventas todavía no está desplegado. Sin él,
el reporte de ventas filtrado por organizador falla contra Firestore real.

```bash
npx --yes firebase-tools@13.35.1 login
```

```bash
npx --yes firebase-tools@13.35.1 deploy --only firestore:indexes --project hoydonde-f5a05
```

Si pregunta si borrar índices que existen en el proyecto y no están en el archivo, respondé **No**. El índice
tarda unos minutos en quedar listo (Firebase → Firestore → Índices).

---

## 5. Probar todo en tu máquina primero

```bash
dotnet run --project HoyDonde.API --urls "http://0.0.0.0:5053"
```

Con `EXPO_PUBLIC_API_URL=http://<IP-de-tu-máquina>:5053/api` en `HoyDonde-frontend/.env`:

```bash
cd HoyDonde-frontend && npm run start:lan
```

Checklist con la cuenta Administrador:

- [ ] **Backups → Crear copia manual**: aparece "En curso"; tocá actualizar arriba a la derecha hasta que diga
      **Completada** (puede tardar un par de minutos). Si queda **Fallida**, el motivo está en la consola donde
      corre la API (casi siempre falta un permiso del paso 3 o el bucket del paso 2).
- [ ] **Copia automática**: activala, elegí la **hora siguiente** a la actual y guardá. Tiene que mostrar
      "Próxima copia". La API revisa cada 5 minutos: unos minutos después de esa hora aparece en el historial una
      **Copia automática programada**.
- [ ] **Reportes → Auditoría → Aplicar filtros**: tienen que aparecer la copia manual (con tu email), la
      automática (actor **Sistema (automático)**) y el cambio de programación. Probá filtrar por *Copias de
      seguridad*, por actor *Sistema* y la búsqueda por texto.
- [ ] Creá un evento de prueba y publicalo: tiene que aparecer en la auditoría como *Evento creado* y *Evento
      publicado*.
- [ ] **Generar y compartir PDF** de la auditoría.

---

## 6. Desplegar la API en Cloud Run

### 6.1. Cuenta de servicio de Cloud Run (una sola vez)

En Cloud Run la API **no** usa el archivo JSON: usa una cuenta de servicio propia (Application Default
Credentials). Creala y dale los permisos:

```bash
gcloud iam service-accounts create hoydonde-run --display-name="HoyDonde API (Cloud Run)"
```

```bash
export RUN_SA="hoydonde-run@hoydonde-f5a05.iam.gserviceaccount.com"
```

```bash
gcloud projects add-iam-policy-binding hoydonde-f5a05 --member="serviceAccount:$RUN_SA" --role="roles/datastore.user"
```

```bash
gcloud projects add-iam-policy-binding hoydonde-f5a05 --member="serviceAccount:$RUN_SA" --role="roles/datastore.importExportAdmin"
```

```bash
gcloud projects add-iam-policy-binding hoydonde-f5a05 --member="serviceAccount:$RUN_SA" --role="roles/firebaseauth.admin"
```

```bash
gcloud storage buckets add-iam-policy-binding gs://hoydonde-f5a05-backups --member="serviceAccount:$RUN_SA" --role="roles/storage.objectAdmin"
```

`firebaseauth.admin` es para que el Administrador pueda crear cuentas, activarlas/desactivarlas y generar enlaces
de recuperación.

### 6.2. Deploy

Desde la raíz del repo (Cloud Build construye la imagen con el `Dockerfile`):

```bash
gcloud run deploy hoydonde-api --source . --region us-central1 --service-account "hoydonde-run@hoydonde-f5a05.iam.gserviceaccount.com" --set-env-vars "Firebase__ProjectId=hoydonde-f5a05,FirestoreBackups__BucketName=hoydonde-f5a05-backups" --min-instances=1 --no-cpu-throttling --allow-unauthenticated
```

- `--min-instances=1 --no-cpu-throttling` mantiene la API siempre prendida: sin eso, Cloud Run la apaga cuando
  no hay uso y **la copia automática no se dispara a horario** (solo se recupera cuando el Administrador abre
  Backups). Tiene costo mientras esté activo. Si querés ahorrar, dejalo así solo los días de presentación y
  después bajalo:

  ```bash
  gcloud run services update hoydonde-api --region us-central1 --min-instances=0
  ```

- `--allow-unauthenticated` solo deja llegar a la app; cada ruta de negocio sigue exigiendo el token de Firebase
  y su permiso.

Al terminar, el comando muestra la URL del servicio. Comprobá que responde:

```bash
curl -i https://<URL-DEL-SERVICIO>/healthz
```

Tiene que devolver `200` con `{"status":"ok"}`.

### 6.3. Apuntar la app a Cloud Run

En `HoyDonde-frontend/.env`:

```
EXPO_PUBLIC_API_URL=https://<URL-DEL-SERVICIO>/api
```

Reiniciá Expo (`npm run start:lan`) para que tome el cambio, y repetí el checklist del paso 5.

---

## 7. El día de la clase

Lo que puede fallar en la facultad no es la API (si está en Cloud Run, vive en Google) sino la conexión entre
**el celular y Expo** en la notebook: muchas redes universitarias bloquean que dos dispositivos se vean entre sí.

- **Opción más segura:** prendé el **hotspot del celular** y conectá la notebook a ese hotspot. Celular y
  notebook quedan en la misma red sin depender del Wi-Fi de la facultad.
- **Alternativa:** `npx expo start --tunnel` (la primera vez pide instalar `@expo/ngrok`; probalo en casa antes).
- **Plan B:** si Cloud Run no está desplegado, corré la API en la notebook (paso 5) con la notebook y el celular en
  el hotspot. Funciona igual, incluida la copia automática, mientras la API esté prendida.
- La noche anterior: abrí la app, entrá como Administrador y verificá que **Backups** y **Auditoría** cargan.

Guion sugerido (5 minutos, todo desde la cuenta Administrador):

1. **Backups → Crear copia manual** → mostrar que pasa a *Completada*.
2. **Copia automática**: activarla, elegir diaria y hora, guardar → mostrar "Próxima copia" y la retención.
3. Mostrar en el historial una **Copia automática programada** (dejala programada desde el día anterior para que
   ya haya alguna).
4. **Reportes → Auditoría**: filtrar por *Copias de seguridad*, después por actor *Sistema (automático)*,
   después por texto (el nombre de un evento) → **Generar PDF**.
5. Cerrar con el punto que le importa al profesor: **todo se hizo desde la app, con la cuenta Administrador,
   sin entrar a la consola de Firebase ni a la base de datos.**
