# Installing modules

This guide assumes nothing. If you have never installed a module in any Bible
program, start at the top and follow it in order. Every button name below is
written exactly as it appears in GRT Bible.

---

## 1. What a module is

A module is one file that holds one book of material. GRT Bible reads nine
kinds:

| Kind | What it is | Where you see it |
|---|---|---|
| Bible | a translation, verse by verse | the translation list in the toolbar |
| Commentary | notes on passages, written by an author | Library, **This passage**, under Commentary |
| Cross-references | for each verse, other verses that speak of the same thing | Library, **This passage**, under Cross-references |
| Dictionary or lexicon | entries by headword, such as Easton's Bible Dictionary or Strong's | Library, **Dictionary** |
| Book | a work divided into parts and sections, such as Josephus | Library, **Books**, and **This passage**, under **In the books** |
| Critical apparatus | where the editions of a text differ | Library, **This passage**, under **Variants** |
| Harmony of the Gospels | the sections the Gospels share | Library, **This passage**, under **Parallels**, and **Synopsis** |
| Atlas of places and events | places with their position and dated events | Library, **Map** and **Timeline** |
| People of the Bible | people with their verses and families | Library, **People**, and **This passage**, under **People in this chapter** |

The last four come only as `.grtb` files: there is no SWORD or USFM form of
them.

Modules come in three formats:

- **`.grtb`**: GRT Bible's own format. One file, ready to install as it is.
- **SWORD**: the format of CrossWire and of programs such as Xiphos and
  BibleTime. A SWORD module is a `.zip` file with a folder called `mods.d`
  inside it. GRT Bible converts it into a `.grtb` when you install it.
- **USFM**: plain text files used by Bible societies, one per biblical book,
  usually inside a `.zip`. Only translations come in this format.

Nothing is ever downloaded by GRT Bible itself. You download a file with your
browser, or copy it from another computer, and then give it to GRT Bible.

---

## 2. What you already have

The eight translations listed in the README come inside the program. You do
not need to install them, and they cannot be removed.

Each release on GitHub also carries study modules as separate `.grtb` files,
beside the program packages. Today that is:

| File | Kind | Size | Licence |
|---|---|---|---|
| `TSK.grtb` | Cross-references: the Treasury of Scripture Knowledge, about 66,000 groups of references | 8 MB | Public domain |
| `SBLGNT.grtb` | Bible: the SBL Greek New Testament, word by word, with its syntax | 13 MB | CC BY 4.0 and CC BY-SA 3.0 |
| `OSHB.grtb` | Bible: the Hebrew Old Testament, word by word, with its syntax | 33 MB | Public domain, with CC BY 4.0 morphology and syntax |
| `BDB.grtb` | Lexicon: Brown-Driver-Briggs, Hebrew | 3 MB | Public domain, CC BY 4.0 transcription |
| `STRONGG.grtb` | Lexicon: Strong's Greek | 2 MB | Public domain |
| `STRONGH.grtb` | Lexicon: Strong's Hebrew | 2 MB | Public domain |
| `ABBOTT.grtb` | Lexicon: Abbott-Smith, Greek | 4 MB | Public domain |
| `HAYDOCK.grtb` | Commentary: Haydock, on every book | 11 MB | Public domain |
| `CATENA.grtb` | Commentary: the Catena Aurea of Thomas Aquinas, on the Gospels | 7 MB | Public domain |
| `FATHERS.grtb` | Commentary: the Fathers on Scripture, short excerpts | 1 MB | Public domain |
| `EASTON.grtb` | Dictionary: Easton's Bible Dictionary | 5 MB | Public domain |
| `SMITH.grtb` | Dictionary: Smith's Bible Dictionary | 5 MB | Public domain |
| `NAVE.grtb` | Topical index: Nave's Topical Bible | 7 MB | Public domain |
| `SBLGNTAPP.grtb` | Apparatus: where the editions of the Greek New Testament differ | 1 MB | CC BY 4.0 |
| `EUSEBIUS.grtb` | Harmony: the Eusebian canons of the four Gospels | 0.2 MB | Public domain |
| `ATLAS.grtb` | Atlas: places with their position, dated events, a map of the lands of the Bible | 0.7 MB | CC BY-SA 4.0 |
| `PEOPLE.grtb` | People: 3,067 people of the Bible with their verses and families | 2.3 MB | CC BY-SA 4.0 |
| `CATECHISM.grtb` | Book: the Catechism of the Council of Trent | 1.3 MB | Public domain |
| `SAINTS.grtb` | Book: a life of a saint for every day of the year | 1.1 MB | Public domain |
| `ANF.grtb` | Book: the Ante-Nicene Fathers, complete but for volume 9 | 33 MB | Public domain |
| `NPNF1.grtb` | Book: the Nicene and Post-Nicene Fathers, first series | 44 MB | Public domain |
| `NPNF2.grtb` | Book: the Nicene and Post-Nicene Fathers, second series | 42 MB | Public domain |

The release's `SHA256SUMS` file covers these too.

**For the original languages**, install `SBLGNT.grtb` for Greek and
`OSHB.grtb` for Hebrew, then at least one lexicon of each: `ABBOTT.grtb` or
`STRONGG.grtb` for Greek, `BDB.grtb` or `STRONGH.grtb` for Hebrew. Then:

1. Choose **SBLGNT** or **OSHB** in the translation list of the toolbar.
2. Click **Words** in the toolbar. Each word now shows its lemma,
   transliteration, a short meaning, its form and its Strong's number.
3. Click a word. The library opens on **Word**: how often the word occurs and
   in which books, its forms, and what each installed lexicon says.
4. **Find every occurrence** lists them in the search panel;
   **Export for Grid…** saves them as a `.csv` file that GRT Grid opens with
   **Import CSV**.

**For commentaries and dictionaries**, install any of `HAYDOCK.grtb`,
`CATENA.grtb` and `FATHERS.grtb`, and any of `EASTON.grtb`, `SMITH.grtb` and
`NAVE.grtb`. Then:

1. Click a verse, or just read: the library follows the first verse in view.
2. Open **Library**, tab **This passage**. Under **Commentary** you see what
   the first commentary says about the verse.
3. To read another one beside it, choose it in **Add a commentary beside…**.
   Up to four sit side by side; **×** closes one. On a phone they sit one
   under the other.
4. Under **In the dictionaries**, the entries that cite the verse are listed by
   dictionary. Click one to read it in the **Dictionary** tab.

The Catena Aurea covers only the four Gospels, and the Fathers only the verses
they quote; on any other verse the panel says so.

**For variants, parallels, the map and the timeline**, install
`SBLGNTAPP.grtb`, `EUSEBIUS.grtb` and `ATLAS.grtb`. Then:

1. Select a verse of the New Testament and open **Library**, tab **This
   passage**. Under **Variants**, each line gives the words of the SBLGNT with
   the editions that print them, then after `]` the other readings with theirs.
   **Sigla** says which edition each abbreviation names.
2. In a Gospel, **Parallels** sets beside the verse the passages the other
   Gospels tell of the same thing, in the translation you are reading. A
   section no other Gospel shares says so.
3. **Places in this chapter** lists the places named; **Show them on the map**
   opens the **Map** tab. Drag the map to move it, use the wheel or **+** and
   **−** to zoom, and click a place for every verse that names it.
4. The **Timeline** tab lists the dated events and marks those of the chapter
   you are reading.

**For the Fathers, the Catechism and the saints**, install any of
`ANF.grtb`, `NPNF1.grtb`, `NPNF2.grtb`, `CATECHISM.grtb` and `SAINTS.grtb`.
Then open **Library**, tab **Books**, choose the book, and open a volume, a
work and a chapter. A reference in the text opens the verse. The lives of the
saints are under their month, one for each day; the saint of the day is also
on the **Today** page of **Study**.

The other way round, from a verse to the books: open **Library**, tab **This
passage**. Under **In the books**, each book lists the sections that cite the
verse, the Catechism's paragraphs among them. Click one to read it.

**For the synopsis of the Gospels**, install `EUSEBIUS.grtb`. Open
**Library**, tab **Synopsis**, and choose a Gospel and a chapter. Each section
of the chapter is a row, with what the other Gospels tell of it beside it. In
a narrow panel the Gospels sit one under the other; **Side by side** opens
them in four columns over the whole window. Click a reference to read it.

**For the people of the Bible**, install `PEOPLE.grtb`. Under **People in this
chapter**, in **This passage**, are the people named in the chapter you are
reading. The **People** tab finds anyone by name: type in **Find a person**.
A person's page shows the parents, partner, brothers and sisters and children,
the line of ancestors, what Easton's dictionary says when it has an entry, and
every verse that names them.

**For the syntax of the original languages**, `SBLGNT.grtb` and `OSHB.grtb`
already carry it. With **Words** on, each word shows its role in the clause
(subject, verb, object and the others, in colour); point at a word to see the
verb it depends on. **Settings**, **Syntax under each word of the
interlinear**, turns it off.

**Signatures.** The packs published with GRT Bible are signed. **Installed**
shows `Signed by GRT Project, key 4f4d 552e 5af3 eacd.` under each one, and
**Check the signature** checks it again. A pack changed after it was signed
is refused at installation with `This pack was refused: the module was
changed after it was signed.` A pack you converted yourself is not signed, and
the library says so; it works the same.

**About the licences.** Six of these packs carry Creative Commons licences.
They let you use, copy and share the files freely, on one condition: the
authors are named, as each module does in its licence line. `SBLGNT.grtb`
must also be shared under the same licence as its parsing (CC BY-SA). Nothing
changes for the program itself, which stays MIT. `ATLAS.grtb` and
`PEOPLE.grtb`, like `SBLGNT.grtb`, are shared under the same licence as their
source (CC BY-SA).

---

## 3. Where to find more

### SWORD modules from CrossWire

CrossWire publishes hundreds of free modules. The list, by kind, is at
`https://www.crosswire.org/sword/modules/`. Every module has a page that tells
you its kind, its size and its licence, for example
`https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=TSK`.

The file itself is always at this address, with the module's name in place of
`NAME`:

```
https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/NAME.zip
```

Some that work well with GRT Bible:

| Name | Kind | Size of the download |
|---|---|---|
| `TSK` | Commentary that GRT Bible offers to read as cross-references | 2.6 MB |
| `Catena` | Commentary: the Catena Aurea of Thomas Aquinas, on the Gospels | 2.3 MB |
| `MHC` | Commentary: Matthew Henry, the whole Bible | 15 MB |
| `Easton` | Dictionary: Easton's Bible Dictionary | 1.4 MB |
| `Nave` | Dictionary: Nave's Topical Bible | 1.3 MB |
| `StrongsGreek` | Lexicon: Strong's Greek dictionary | 0.6 MB |
| `StrongsHebrew` | Lexicon: Strong's Hebrew dictionary | 0.5 MB |
| `Josephus` | Book: the complete works of Flavius Josephus | 1.6 MB |
| `DRC` | Bible: Douay-Rheims, Challoner revision | 1.7 MB |

**Check the licence before you install.** On the module's page, or inside the
`.zip` in the file `mods.d/NAME.conf`, the line `DistributionLicense=` says
what you may do with it. GRT Bible shows the same line in the library after
installing. Only install modules you have the right to use.

Some modules are sold and locked with a key (`CipherKey` in their `.conf`).
GRT Bible does not open locked modules.

### USFM translations from eBible.org

`https://ebible.org/download.php` lists translations in many languages. Choose
the **USFM** download of a translation: it is a `.zip` whose name ends in
`_usfm.zip`.

---

## 4. Installing on Linux

### 4.1 Download the file

1. Open your web browser (Firefox, for example).
2. Go to the address of the module, for example
   `https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/Easton.zip`,
   or to the release page for a `.grtb` file.
3. The browser saves the file in your **Downloads** folder. On an Italian
   desktop that folder is called **Scaricati**; on other languages it has the
   name of that language. It is the folder your browser opens when you click
   its downloads list.

From a terminal, the same download is one command:

```bash
curl -L -o ~/Downloads/Easton.zip https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/Easton.zip
```

If you installed GRT Bible from the `.deb` package, keep the file in your
**Downloads** or **Documents** folder. The `.deb` installs a security profile
that lets GRT Bible read files there and in what you choose through the file
dialog, and nowhere else. The AppImage and a local build have no such limit.

### 4.2 Install it

1. Open GRT Bible.
2. In the toolbar, click **Library**. A panel opens on the right.
3. At the top of the panel, click the tab **Installed**.
4. Then:
   - for a `.grtb` file, click **Install a .grtb file…**;
   - for a SWORD `.zip` or a USFM `.zip`, click
     **Convert a SWORD or USFM module…**, then **Choose a file…**.
     A SWORD module that you have unpacked into a folder can be chosen with
     **Choose a folder…**: pick the folder that contains `mods.d`.
5. A file dialog opens. Go to **Downloads** (or **Scaricati**), click the file,
   then click **Open**.
6. For a `.grtb` file, GRT Bible checks it and installs it. A message at the top
   says `NAME installed:` followed by what it holds. You are done.
7. For a SWORD or USFM file, a form opens with what GRT Bible found in the file:
   - **Read it as** appears only for a commentary. Leave the suggested choice.
     For the Treasury of Scripture Knowledge it is **Cross-references**, which
     is what you want.
   - **Abbreviation**: a short name, 2 to 10 letters or digits, such as `EAS`.
     It must be different from every module already installed.
   - **Title**: the full name. It is filled in from the module.
   - **Language code**: `en` for English, `it` for Italian, `la` for Latin.
     It is filled in when the module says it.
   - **Verse numbering** appears for Bibles, commentaries and cross-references.
     Leave the suggested choice unless you know it is wrong: it decides which
     verse each note and reference lands on.
8. Click **Import**. The text `Converting… this can take a minute.` appears.
   A small dictionary takes a second; Matthew Henry's commentary takes a few.
9. When it is done the form closes and the message `NAME installed.` appears.

### 4.3 Check that it arrived

1. Still in **Library**, tab **Installed**, the new module has a card under its
   kind: **Bibles**, **Commentaries**, **Cross-references**, **Dictionaries and
   lexicons**, **Books**, **Critical apparatuses**, **Harmonies of the
   Gospels**, **Atlases** or **People of the Bible**.
2. The card says its licence, its source, and
   `Installed from FILE on DATE.` with the name of the file you chose.
3. Then use it:
   - a commentary or cross-references: select a verse in the text (click it),
     then click **References** in the bar that appears at the bottom. The tab
     **This passage** shows them;
   - a dictionary: tab **Dictionary**, type the first letters of a word;
   - a book: tab **Books**, then click a part to open it;
   - an apparatus or a harmony: select a verse of the New Testament, then
     **This passage**, under **Variants** or **Parallels**; a harmony also
     opens the **Synopsis** tab;
   - an atlas: the tabs **Map** and **Timeline** appear;
   - people: the tab **People** appears.

Installed modules live in `~/.local/share/org.grt.bible/modules/`. You do not
need to touch that folder; it is where to look if you want a backup.

---

## 5. Installing on Windows

### 5.1 Download the file

1. Open your web browser (Edge, for example).
2. Go to the address of the module or to the release page, as in section 3.
3. The file is saved in your **Downloads** folder, the one File Explorer shows
   under **This PC**. Edge shows it in the downloads list at the top right.

Windows may ask whether to keep a file it does not know. Choose **Keep**. A
`.grtb` or a `.zip` of a module is data, not a program.

### 5.2 Install it

1. Open GRT Bible from the Start menu.
2. Click **Library** in the toolbar, then the tab **Installed**.
3. Click **Install a .grtb file…** for a `.grtb`, or
   **Convert a SWORD or USFM module…** and then **Choose a file…** for a
   `.zip`.
4. In the window that opens, click **Downloads** on the left, select the file
   and click **Open**.
5. For a `.zip`, fill in the form as described in step 7 of section 4.2, then
   click **Import**.

### 5.3 Check that it arrived

As in section 4.3. Installed modules live in
`%APPDATA%\org.grt.bible\modules\`: type that into the address bar of File
Explorer to open it.

---

## 6. Installing on Android

### 6.1 Put the file on the phone

Either:

- **Download it on the phone.** Open Chrome, or any browser, and go to the
  address of the module or to the release page. The file goes into the
  phone's **Download** folder. Chrome shows it under **Downloads** in its menu.

or:

- **Copy it from a computer.**
  1. Connect the phone with a USB cable.
  2. On the phone, pull down the notifications, tap the USB notification and
     choose **File transfer**.
  3. On the computer the phone appears as a drive. Open it, open
     **Internal storage** (or **Internal shared storage**), then the folder
     **Download**, and copy the file there.

### 6.2 Install it

1. Open GRT Bible.
2. In the bar at the bottom, tap **Library**.
3. Tap the tab **Installed**.
4. Tap **Install a .grtb file…** for a `.grtb`, or
   **Convert a SWORD or USFM module…** and then **Choose a file…** for a
   `.zip`.
5. Android's file picker opens. It shows **every file**, not only modules: that
   is expected, because Android does not know the `.grtb` type and cannot
   filter by it. Tap the menu (three lines) at the top left, tap **Downloads**,
   then tap your file.
6. For a `.zip`, the form described in step 7 of section 4.2 opens. Fill it in
   and tap **Import**. Converting on a phone is slower than on a computer:
   Matthew Henry's commentary can take a minute. Keep GRT Bible open meanwhile.

### 6.3 Check that it arrived

As in section 4.3: the card appears in **Installed**, and the material appears
in **This passage** or in its own tab: **Dictionary**, **Books**,
**Synopsis**, **People**, **Map** or **Timeline**. On a phone the tabs that do
not fit scroll sideways: swipe the row of tabs to reach them.

On Android the installed modules live inside the application and are not
visible from the file manager. Uninstalling GRT Bible deletes them; the files
you downloaded stay in **Download**.

---

## 7. When a file is refused

GRT Bible says why. What each message means:

| Message | What it means | What to do |
|---|---|---|
| `This file is not a GRT Bible module (.grtb).` | The file you chose with **Install a .grtb file…** is something else, often a `.zip`. | Use **Convert a SWORD or USFM module…** for a `.zip`. |
| `A module called NAME is already installed. Remove it first to install this one.` | Abbreviations must be unique. | Remove the old one (section 8), or for a conversion choose another **Abbreviation**. |
| `no mods.d/*.conf file: this does not look like a SWORD module` | The `.zip` has no `mods.d` folder. | Check that you downloaded the module and not a web page; a USFM `.zip` is fine. |
| `this module is locked with a cipher key and cannot be imported` | A sold module. | GRT Bible does not open these. |
| `'NAME' uses the driver X, which GRT Bible does not read.` | A kind of SWORD module GRT Bible does not read yet, such as images or personal commentaries. | None for now. |
| `the module holds nothing GRT Bible can read` | The module is empty, or every entry is outside the 73 books of the Catholic canon. | None. |
| `NAME needs a newer GRT Bible (schema N)` | The `.grtb` was made by a later version. | Update GRT Bible. |
| `module kind 'X' is not one this version reads` | The `.grtb` holds a kind of material added in a later version. | Update GRT Bible. |
| `the module file is damaged: ...` | The file was cut short or changed while downloading. | Download it again and compare it with `SHA256SUMS`. |
| `the .conf points outside the module` | The module's `.conf` names a folder outside itself. | Do not use that file. |
| `the archive names a file outside itself` | A file inside the `.zip` is named with `../` or a full path. | Do not use that file. |
| `... expands N times, which no module text does` | A file inside the `.zip` grows far more than any text does when unpacked. | Do not use that file. |
| `the archive holds N files, more than any module` | More than 20,000 files inside the `.zip`. | Do not use that file. |
| `the module holds a view or trigger` | A `.grtb` file contains database parts no module needs. | Do not use that file. |
| `This pack was refused: the module was changed after it was signed.` | Something in the file differs from what was signed: damage, or a change made on purpose. | Download it again from the release page and compare it with `SHA256SUMS`. |
| `the module carries a signature in a form this version does not read` | The pack was signed by a later version. | Update GRT Bible. |

On Linux, if you check a download from the release page:

```bash
cd ~/Downloads
sha256sum -c SHA256SUMS --ignore-missing
```

Each line must end in `OK`.

---

## 8. Removing a module

1. **Library**, tab **Installed**.
2. On the module's card, click **Remove**, then confirm.

Your notes, highlights and bookmarks are not touched: they belong to verses,
not to modules. Translations that come with the program have no **Remove**
button.

---

## 9. Making a `.grtb` yourself

For people who build GRT Bible from source. The converter writes the same file
the program writes when it imports:

```bash
cargo build --release -p grtb-convert
target/release/grtb-convert sword Easton.zip \
  --id eng-easton --abbreviation EAS --title "Easton's Bible Dictionary" \
  --language en --license "Public domain" -o EAS.grtb
target/release/grtb-convert info EAS.grtb
```

`--as crossrefs` reads a commentary as cross-references. The original-language
packs come from `grtb-convert morphgnt`, `oshb` and `bdb`; the sources and the
commits they were taken at are listed in `scripts/convert-packs.sh`. The same input always
gives the same bytes, so a module can be checked by its checksum.
`scripts/convert-packs.sh` builds the packs published with each release.
