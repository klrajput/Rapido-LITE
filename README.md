# Rapido-lite (W3Grads PS05)

Lightweight ride booking: rider, captain and admin apps in one repo.
MERN + Socket.io + Leaflet/OSRM. Academic project. No real rides, payments or drivers.

## Local setup

```bash
cp .env.example .env          # set MONGO_URI + JWT_SECRET
npm run install:all
npm run seed
npm run dev:server            # http://localhost:5050
npm run dev:client            # http://localhost:5173
npm run simulate              # 20 captains on real roads
```

Demo accounts: `admin@demo.com / Admin@123`, `rider1@demo.com / Rider@123`,
`captain1@demo.com / Captain@123`. Full tables, API list and known limitations are filled in
at the end of the build.

## Race proof

```bash
npm run race
```

Pass condition: exactly one of two simultaneous rides gets the single free captain.
