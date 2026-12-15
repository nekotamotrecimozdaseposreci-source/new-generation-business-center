# NGBC Business — priprema za objavu

## Stranice
- /ngbc-business.html#anketa — poslovna anketa, pravila grananja, rezultat.
- /ngbc-business.html#akademija — pristup snimcima kroz postojeći Moj NGBC nalog.
- /ngbc-business.html#admin — odgovori, podešavanja, unos i izmena edukacija, ručna potvrda pristupa.
- /api/business — server, bez javnog izlaganja odgovora ili šifara zaštićenih edukacija.

## Potrebno pre objave
1. Povezati ispravan Vercel projekat sa repozitorijumom. Napraviti preview iz ove grane, ne menjati produkciju dok se ne provere scenariji.
2. Koristiti postojeće Redis REST varijable (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN ili postojeće KV/STORAGE varijante). Za test koristiti izdvojeno skladište i testni nalog, ne stvarne podatke.
3. Administracija koristi postojeću promenjenu NGBC lozinku iz Redis-a ili NGBC365_ADMIN_PASSWORD iz zaštićenog okruženja. Nema javne podrazumevane lozinke.
4. U Admin → Podešavanja dodati stvarni Oriflame pozivni link, javni video dobrodošlice, kontakt i tačne važeće uslove saradnje/troškove i pristupa edukacijama.
5. Proveriti postojeću registraciju Moj NGBC, prijavu, slanje ankete uz saglasnost, čitanje odgovora, izvoz CSV-a, odobrenje pristupa i dodavanje Zoom snimka. Testirati da korisnik bez odobrenja ne može dobiti privatne linkove i šifre ni direktnim API zahtevom.
6. Pre prikupljanja podataka potvrditi tekst obaveštenja o privatnosti, kontakt za brisanje podataka, rok čuvanja i odgovornost administratora. Učesnik može prekinuti popunjavanje, ali za završetak i prikaz rezultata neophodno je uspešno slanje odgovora uz saglasnost; sačuvani odgovori ističu nakon 90 dana, prikaz uključuje do 500 najnovijih zapisa. Na odobrene naloge i edukacije primenjuje se poseban režim čuvanja.
7. Tek posle uspešne provere i odobrenja objaviti na glavnom sajtu.

## Uređivanje edukacija
Admin → Edukacije → Dodaj edukaciju. Uneti kategoriju, naslov, HTTPS link snimka, šifru, opis, trajanje i nivo pristupa. Označiti objavljeno ili sakriveno. Za uvodne snimke po oblastima može se dodati posebna edukacija pod nazivom Dobrodošlica.
Šifre ne idu u javni GitHub kod. Ovlašćeni gledaoci mogu ih kopirati i proslediti; ovo nije DRM zaštita. Oznaka završenosti predstavlja samoprijavu, ne dokaz gledanja.

## Poznate granice prve verzije
- Ručna potvrda Oriflame registracije; nema integracije sa Oriflame bazom.
- U ovoj verziji izmene anketnih pitanja zahtevaju promenu datoteke ngbc-business-questions.js; unos edukacija i pozivnog linka ne zahteva kod.
- Nema automatskog praćenja odustajanja, slanja poruka ili povezivanja anonimne prethodne ankete sa kasnije kreiranim nalogom. Odgovori se šalju uz saglasnost na završnom koraku, pre prikaza rezultata; prijava nije neophodna. Kontakt je opcioni.
- Planovi i zarada su ciljevi, ne garantovani rezultati. Za komercijalne uslove potreban je aktuelan zvanični opis.
- Sintaksa tri nove datoteke i sedam primera grananja provereni su bez stvarne baze; test u pregledaču i integracioni testovi nisu izvršeni.
