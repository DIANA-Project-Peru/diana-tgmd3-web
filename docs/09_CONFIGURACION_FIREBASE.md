# 09 · Configuración de Firebase

Cree **dos proyectos nuevos**: `diana-tgmd3-staging` y `diana-tgmd3-production`. Para el piloto basta el primero. No reutilice los de los anotadores anteriores: publicar estas reglas reemplaza las existentes y dejaría sin acceso a sus aplicaciones.

## 1. Proyecto

1. En la [consola de Firebase](https://console.firebase.google.com), cree el proyecto **sin** Google Analytics.
2. **Authentication** → habilite solo «Correo electrónico/contraseña».
3. **Firestore Database** → cree la base en modo de producción. La región no se puede cambiar después: consulte los requisitos de protección de datos del proyecto.
4. No habilite Storage.
5. **Configuración del proyecto → Sus apps → Web**: registre la aplicación y copie la configuración.

## 2. Variables

Para desarrollar contra el proyecto de pruebas, copie `.env.example` a `.env.local` y complete los valores. En Netlify se definen como variables de entorno (documento 10).

Son la configuración pública del SDK: identifican el proyecto y no conceden permisos. Una cuenta de servicio sí es secreta; esta aplicación no usa ninguna.

`VITE_APP_ENV` declara qué proyecto es: `staging` muestra «Entorno de pruebas» en la cabecera. La aplicación se niega a arrancar si falta, si se mezclan emuladores con un proyecto real o si el servidor de desarrollo apunta a producción. Ese valor lo escribe usted: compruebe que corresponde al `PROJECT_ID`.

## 3. Reglas

```bash
npm run test:rules
```

```bash
npx firebase login
```

```bash
npx firebase deploy --only firestore --project ID_DEL_PROYECTO
```

`firestore.indexes.json` está vacío a propósito: las consultas solo usan igualdades y no necesitan índices compuestos.

## 4. Primer administrador

Solo se hace una vez, en la consola, porque ninguna regla permite crear un administrador desde la web sin que exista otro.

1. **Authentication → Agregar usuario**: correo y una contraseña temporal. Copie el UID.
2. **Firestore → Iniciar colección** `users`, con el **UID como id del documento** y estos campos:

| Campo | Tipo | Valor |
|---|---|---|
| `uid` | string | el UID |
| `email` | string | el correo |
| `display_name` | string | nombre |
| `code` | string | `ADM01` |
| `role` | string | `admin` |
| `status` | string | `active` |
| `created_by` | string | `consola` |
| `audit_ref` | string | `consola` |
| `created_at`, `updated_at` | timestamp | ahora |

3. Entre en la aplicación, use «Olvidé mi contraseña» para elegir la definitiva e invite al resto desde «Usuarios».

Cree un segundo administrador: nadie puede cambiar su propio rol.

## 5. Recomendado antes del piloto

- **Authentication → Configuración → Dominios autorizados**: añada el dominio de Netlify.
- Active la protección contra enumeración de correos y una política de contraseñas.
- Traduzca la plantilla del correo de restablecimiento.
- En Google Cloud, restrinja la clave de API a los dominios de la aplicación.
- Defina alertas de presupuesto y copias de seguridad de Firestore. Las copias programadas requieren el plan de pago.

## Emuladores

| Uso | Auth | Firestore | Proyecto |
|---|---:|---:|---|
| Desarrollo y E2E | 9199 | 8180 | `demo-diana-tgmd3` |
| Pruebas de reglas | — | 8280 | `demo-diana-rules` |

Los puertos no coinciden con los de los anotadores anteriores. `npm run seed:emulator` se niega si ya hay cuentas; `-- --reset` lo borra todo. Las pruebas E2E usan los mismos puertos con su propio emulador vacío: si `pilot:local` está abierto no arrancan, así que no pueden borrar un ensayo.
