# Heroes of the Colosseum

Belső nézetes gladiátoros kardozós játék böngészőben. Egy kard, egy ellenfél, és a harc a halálig tart.

## Játék

Nyisd meg az `index.html` fájlt egy asztali böngészőben. Telepíteni nem kell semmit, internet sem kell hozzá.

| Irányítás | |
|---|---|
| Egér | a kard mozgatása; gyors mozdulattal vágsz |
| Bal gomb | szúrás |
| Jobb gomb nyomva | védés, az egérrel irányítva |
| W A S D vagy nyilak | lépés |
| Szóköz | ugrás |
| P / M | szünet / némítás |

A sebzés a penge valódi sebességétől és a találat helyétől függ. A futás, az ugrás és a csapkodás kifáraszt: fáradtan lassabban mozogsz, lassabb a kardod, és gyengébbet ütsz. Megállva hamar kifújod magad, de a hosszú harc tartósan is kimerít (a sárga csík csíkozott része). Az ellenfél ugyanígy fárad. Minden győzelem után gyorsabb ellenfél jön.

## Fejlesztés

```bash
npm install
npm start
```

A játék ezután a http://localhost:8000 címen fut. `npm test` futtatja a harc tesztjeit, `npm run build` újraépíti az `index.html`-t.

- `src/sim.js`: mozgás, kardok, találatok, az ellenfél viselkedése (megjelenítés nélkül)
- `src/view.js`: aréna, figurák, effektek
- `src/audio.js`: futás közben előállított hangok
- `src/main.js`: irányítás, menü, játékciklus
- `src/index.html`: oldalsablon és stílusok

A gyökérben lévő `index.html` generált fájl, ne kézzel szerkeszd.
