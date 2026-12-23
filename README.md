# No Hero Wars

Joc de strategie în timp real pentru browser, în limba română. Prototip personal, inspirat de jocurile de strategie din anii '90. Codul, desenele, numele și textele sunt originale; nu conține cod sau resurse din Command & Conquer și nu are legătură cu Electronic Arts.

Nu există pas de build și nici server propriu. Local: `npx http-server .`, apoi deschide adresa afișată.

## Pe GitHub Pages

În repository: Settings, Pages, „Deploy from a branch”, ramura `main`, dosarul `/ (root)`.

## Conturi (opțional)

Fără configurare, jocul merge fără conturi și păstrează totul doar în browser. Pentru conturi:

1. În [consola Firebase](https://console.firebase.google.com) creează un proiect pe planul Spark, care nu cere card.
2. Security, Authentication, Sign-in method: pornește Google.
3. Authentication, Settings, Authorized domains: adaugă domeniul paginii, de forma `nume.github.io`.
4. Creează o bază Firestore. Regiunea nu se mai poate schimba după aceea; alege una din UE dacă vrei datele acolo.
5. Pune regulile din `firestore.rules` în fila Rules a bazei și publică-le. Fără ele, datele nu sunt protejate.
6. Adaugă o aplicație Web și copiază datele ei în `js/cont-config.js`.

Cheia din configurare identifică proiectul și nu este o parolă; accesul îl decid regulile.

Ce se păstrează: Firebase Authentication ține numele, adresa de e-mail și poza contului Google. Firestore ține, sub un identificator, partida salvată și misiunile câștigate. „Șterge contul” din meniu le șterge pe toate.

## Surse și licențe

- Font: Jersey 10, Copyright 2023 The Soft Type Project Authors (https://github.com/scfried/soft-type-jersey), licența SIL Open Font License 1.1, https://openfontlicense.org.
- Sunetele de arme și exploziile: prelucrate din „The Free Firearm Sound Library”, CC0, de Ben Jaszczak, Brian Nelson, Kevin Heras și Matthew Nanney (opengameart.org). Restul sunetelor și muzica sunt generate de joc.
- **Vocile unităților** sunt sintetice, făcute cu modelul Piper `ro_RO-mihai-medium`. Înregistrările românești din care a învățat sunt CC0 (https://github.com/NabuCasa/voice-datasets), dar modelul a pornit de la vocea engleză „lessac”, a cărei [licență](https://www.cstr.ed.ac.uk/projects/blizzard/2013/lessac_blizzard2013/license.html) permite doar cercetarea și exclude uzul comercial. Licența nu spune clar ce se întâmplă cu modelele derivate. Nu folosi comercial fișierele din `voci/`. Urmează să fie înlocuite. Jocul merge și fără dosarul `voci/`.

Pentru restul conținutului nu este acordată încă nicio licență de refolosire.
