/**
 * Traditional prayers, in the public domain: Latin from the Roman books, English from the
 * catechisms of the nineteenth century, Italian from the Catechism of Pius X (1912) or
 * translated here from the Latin.
 */

export const LANGUAGES = { la: 'Latina', en: 'English', it: 'Italiano' };

export const PRAYERS = [
  {
    id: 'sign',
    title: { en: 'Sign of the Cross', it: 'Segno della Croce', la: 'Signum Crucis' },
    text: {
      la: 'In nomine Patris, et Filii, et Spiritus Sancti. Amen.',
      en: 'In the name of the Father, and of the Son, and of the Holy Ghost. Amen.',
      it: 'Nel nome del Padre e del Figliuolo e dello Spirito Santo. Amen.',
    },
  },
  {
    id: 'pater',
    title: { en: 'Our Father', it: 'Padre nostro', la: 'Pater noster' },
    text: {
      la: 'Pater noster, qui es in caelis, sanctificetur nomen tuum. Adveniat regnum tuum. Fiat voluntas tua, sicut in caelo et in terra. Panem nostrum quotidianum da nobis hodie, et dimitte nobis debita nostra, sicut et nos dimittimus debitoribus nostris. Et ne nos inducas in tentationem, sed libera nos a malo. Amen.',
      en: 'Our Father, who art in heaven, hallowed be thy name; thy kingdom come; thy will be done on earth as it is in heaven. Give us this day our daily bread; and forgive us our trespasses, as we forgive those who trespass against us; and lead us not into temptation, but deliver us from evil. Amen.',
      it: "Padre nostro, che sei ne' cieli, sia santificato il nome tuo; venga il regno tuo; sia fatta la volontà tua, come in cielo così in terra. Dacci oggi il nostro pane quotidiano; e rimetti a noi i nostri debiti, come noi li rimettiamo ai nostri debitori; e non c'indurre in tentazione, ma liberaci dal male. Amen.",
    },
  },
  {
    id: 'ave',
    title: { en: 'Hail Mary', it: 'Ave Maria', la: 'Ave Maria' },
    text: {
      la: 'Ave Maria, gratia plena, Dominus tecum. Benedicta tu in mulieribus, et benedictus fructus ventris tui, Iesus. Sancta Maria, Mater Dei, ora pro nobis peccatoribus, nunc et in hora mortis nostrae. Amen.',
      en: 'Hail Mary, full of grace, the Lord is with thee; blessed art thou among women, and blessed is the fruit of thy womb, Jesus. Holy Mary, Mother of God, pray for us sinners, now and at the hour of our death. Amen.',
      it: 'Ave, o Maria, piena di grazia, il Signore è teco; tu sei benedetta fra le donne, e benedetto è il frutto del ventre tuo, Gesù. Santa Maria, Madre di Dio, prega per noi peccatori, adesso e nell’ora della nostra morte. Amen.',
    },
  },
  {
    id: 'gloria',
    title: { en: 'Glory Be', it: 'Gloria al Padre', la: 'Gloria Patri' },
    text: {
      la: 'Gloria Patri, et Filio, et Spiritui Sancto. Sicut erat in principio, et nunc, et semper, et in saecula saeculorum. Amen.',
      en: 'Glory be to the Father, and to the Son, and to the Holy Ghost. As it was in the beginning, is now, and ever shall be, world without end. Amen.',
      it: 'Gloria al Padre e al Figliuolo e allo Spirito Santo. Come era nel principio, e ora e sempre, e nei secoli dei secoli. Amen.',
    },
  },
  {
    id: 'fatima',
    title: { en: 'O my Jesus', it: 'O Gesù mio', la: 'Domine Iesu' },
    text: {
      la: 'Domine Iesu, dimitte nobis debita nostra, salva nos ab igne inferni, perduc in caelum omnes animas, praesertim eas, quae misericordiae tuae maxime indigent.',
      en: 'O my Jesus, forgive us our sins, save us from the fires of hell, lead all souls to heaven, especially those in most need of thy mercy.',
      it: 'O Gesù mio, perdona le nostre colpe, preservaci dal fuoco dell’inferno, porta in cielo tutte le anime, specialmente le più bisognose della tua misericordia.',
    },
  },
  {
    id: 'credo',
    title: { en: "Apostles' Creed", it: 'Credo degli Apostoli', la: 'Symbolum Apostolorum' },
    text: {
      la: 'Credo in Deum Patrem omnipotentem, Creatorem caeli et terrae. Et in Iesum Christum, Filium eius unicum, Dominum nostrum, qui conceptus est de Spiritu Sancto, natus ex Maria Virgine, passus sub Pontio Pilato, crucifixus, mortuus, et sepultus, descendit ad inferos, tertia die resurrexit a mortuis, ascendit ad caelos, sedet ad dexteram Dei Patris omnipotentis, inde venturus est iudicare vivos et mortuos. Credo in Spiritum Sanctum, sanctam Ecclesiam catholicam, sanctorum communionem, remissionem peccatorum, carnis resurrectionem, vitam aeternam. Amen.',
      en: 'I believe in God, the Father almighty, Creator of heaven and earth; and in Jesus Christ, his only Son, our Lord; who was conceived by the Holy Ghost, born of the Virgin Mary, suffered under Pontius Pilate, was crucified, died, and was buried. He descended into hell; the third day he rose again from the dead; he ascended into heaven, and sitteth at the right hand of God the Father almighty; from thence he shall come to judge the living and the dead. I believe in the Holy Ghost, the holy Catholic Church, the communion of saints, the forgiveness of sins, the resurrection of the body, and life everlasting. Amen.',
      it: 'Io credo in Dio Padre onnipotente, Creatore del cielo e della terra; e in Gesù Cristo, suo unico Figliuolo, Signor nostro; il quale fu concepito di Spirito Santo, nacque da Maria Vergine; patì sotto Ponzio Pilato, fu crocifisso, morì e fu sepolto; discese all’inferno; il terzo giorno risuscitò da morte; salì al cielo, siede alla destra di Dio Padre onnipotente; di là ha da venire a giudicare i vivi e i morti. Credo nello Spirito Santo, la santa Chiesa cattolica, la comunione dei Santi, la remissione dei peccati, la risurrezione della carne, la vita eterna. Amen.',
    },
  },
  {
    id: 'salve',
    title: { en: 'Hail, Holy Queen', it: 'Salve Regina', la: 'Salve Regina' },
    text: {
      la: 'Salve, Regina, Mater misericordiae, vita, dulcedo et spes nostra, salve. Ad te clamamus, exsules filii Hevae. Ad te suspiramus, gementes et flentes in hac lacrimarum valle. Eia ergo, advocata nostra, illos tuos misericordes oculos ad nos converte. Et Iesum, benedictum fructum ventris tui, nobis post hoc exsilium ostende. O clemens, o pia, o dulcis Virgo Maria.',
      en: 'Hail, holy Queen, Mother of mercy, our life, our sweetness and our hope. To thee do we cry, poor banished children of Eve. To thee do we send up our sighs, mourning and weeping in this valley of tears. Turn then, most gracious advocate, thine eyes of mercy toward us, and after this our exile show unto us the blessed fruit of thy womb, Jesus. O clement, O loving, O sweet Virgin Mary.',
      it: 'Salve, Regina, madre di misericordia, vita, dolcezza e speranza nostra, salve. A te ricorriamo, esuli figli di Eva; a te sospiriamo, gementi e piangenti in questa valle di lacrime. Orsù dunque, avvocata nostra, rivolgi a noi gli occhi tuoi misericordiosi. E mostraci, dopo questo esilio, Gesù, il frutto benedetto del ventre tuo. O clemente, o pia, o dolce Vergine Maria.',
    },
  },
  {
    id: 'angelus',
    title: { en: 'Angelus', it: 'Angelus', la: 'Angelus' },
    outside: 'easter',
    text: {
      la: 'V. Angelus Domini nuntiavit Mariae.\nR. Et concepit de Spiritu Sancto.\nAve Maria…\nV. Ecce ancilla Domini.\nR. Fiat mihi secundum verbum tuum.\nAve Maria…\nV. Et Verbum caro factum est.\nR. Et habitavit in nobis.\nAve Maria…\nV. Ora pro nobis, sancta Dei Genetrix.\nR. Ut digni efficiamur promissionibus Christi.\nOremus. Gratiam tuam, quaesumus, Domine, mentibus nostris infunde; ut qui, Angelo nuntiante, Christi Filii tui incarnationem cognovimus, per passionem eius et crucem ad resurrectionis gloriam perducamur. Per eundem Christum Dominum nostrum. Amen.',
      en: 'V. The Angel of the Lord declared unto Mary.\nR. And she conceived of the Holy Ghost.\nHail Mary…\nV. Behold the handmaid of the Lord.\nR. Be it done unto me according to thy word.\nHail Mary…\nV. And the Word was made flesh.\nR. And dwelt among us.\nHail Mary…\nV. Pray for us, O holy Mother of God.\nR. That we may be made worthy of the promises of Christ.\nLet us pray. Pour forth, we beseech thee, O Lord, thy grace into our hearts; that we, to whom the Incarnation of Christ thy Son was made known by the message of an angel, may by his Passion and Cross be brought to the glory of his Resurrection. Through the same Christ our Lord. Amen.',
      it: "V. L'Angelo del Signore portò l'annunzio a Maria.\nR. Ed ella concepì per opera dello Spirito Santo.\nAve Maria…\nV. Ecco l'ancella del Signore.\nR. Si faccia di me secondo la tua parola.\nAve Maria…\nV. E il Verbo si fece carne.\nR. E abitò fra noi.\nAve Maria…\nV. Prega per noi, santa Madre di Dio.\nR. Affinché siamo fatti degni delle promesse di Cristo.\nPreghiamo. Infondi, o Signore, la tua grazia nelle nostre anime; affinché noi, che per l'annunzio dell'Angelo abbiamo conosciuto l'incarnazione di Cristo tuo Figlio, per la sua passione e la sua croce siamo condotti alla gloria della risurrezione. Per lo stesso Cristo nostro Signore. Amen.",
    },
  },
  {
    id: 'regina',
    title: { en: 'Queen of Heaven', it: 'Regina Coeli', la: 'Regina Caeli' },
    only: 'easter',
    text: {
      la: 'Regina caeli, laetare, alleluia.\nQuia quem meruisti portare, alleluia.\nResurrexit, sicut dixit, alleluia.\nOra pro nobis Deum, alleluia.\nV. Gaude et laetare, Virgo Maria, alleluia.\nR. Quia surrexit Dominus vere, alleluia.\nOremus. Deus, qui per resurrectionem Filii tui, Domini nostri Iesu Christi, mundum laetificare dignatus es: praesta, quaesumus, ut per eius Genetricem Virginem Mariam perpetuae capiamus gaudia vitae. Per eundem Christum Dominum nostrum. Amen.',
      en: 'Queen of heaven, rejoice, alleluia.\nFor he whom thou didst merit to bear, alleluia,\nhas risen, as he said, alleluia.\nPray for us to God, alleluia.\nV. Rejoice and be glad, O Virgin Mary, alleluia.\nR. For the Lord has truly risen, alleluia.\nLet us pray. O God, who gave joy to the world through the resurrection of thy Son, our Lord Jesus Christ, grant, we beseech thee, that through his Mother, the Virgin Mary, we may obtain the joys of everlasting life. Through the same Christ our Lord. Amen.',
      it: 'Regina del cielo, rallegrati, alleluia.\nPerché colui che meritasti di portare, alleluia,\nè risorto, come aveva detto, alleluia.\nPrega Dio per noi, alleluia.\nV. Godi e rallegrati, Vergine Maria, alleluia.\nR. Perché il Signore è veramente risorto, alleluia.\nPreghiamo. O Dio, che per la risurrezione del tuo Figlio, il Signore nostro Gesù Cristo, ti sei degnato di allietare il mondo, concedi, ti preghiamo, che per la sua Madre, la Vergine Maria, otteniamo le gioie della vita eterna. Per lo stesso Cristo nostro Signore. Amen.',
    },
  },
  {
    id: 'faith',
    title: { en: 'Act of Faith', it: 'Atto di fede', la: 'Actus fidei' },
    text: {
      la: 'Domine Deus, firma fide credo et confiteor omnia et singula quae sancta Ecclesia catholica proponit, quia tu, Deus, ea omnia revelasti, qui es aeterna veritas et sapientia, quae nec fallere nec falli potest. In hac fide vivere et mori statuo. Amen.',
      en: 'O my God, I firmly believe that thou art one God in three divine Persons, Father, Son, and Holy Ghost; I believe that thy divine Son became man, and died for our sins, and that he will come to judge the living and the dead. I believe these and all the truths which the holy Catholic Church teaches, because thou hast revealed them, who canst neither deceive nor be deceived. Amen.',
      it: 'Mio Dio, perché sei verità infallibile, credo fermamente tutto quello che tu hai rivelato e la santa Chiesa ci propone a credere. Ed espressamente credo in te, unico vero Dio in tre Persone uguali e distinte, Padre, Figliuolo e Spirito Santo; e credo in Gesù Cristo, Figliuolo di Dio incarnato e morto per noi, il quale darà a ciascuno, secondo i meriti, il premio o la pena eterna. Conforme a questa fede voglio sempre vivere. Amen.',
    },
  },
  {
    id: 'hope',
    title: { en: 'Act of Hope', it: 'Atto di speranza', la: 'Actus spei' },
    text: {
      la: 'Domine Deus, spero per gratiam tuam remissionem omnium peccatorum, et post hanc vitam aeternam felicitatem me esse consecuturum, quia tu promisisti, qui es infinite potens, fidelis, benignus et misericors. In hac spe vivere et mori statuo. Amen.',
      en: 'O my God, relying on thy infinite goodness and promises, I hope to obtain pardon of my sins, the help of thy grace, and life everlasting, through the merits of Jesus Christ, my Lord and Redeemer. Amen.',
      it: 'Mio Dio, spero dalla bontà tua, per le tue promesse e per i meriti di Gesù Cristo nostro Salvatore, la vita eterna e le grazie necessarie per meritarla con le buone opere, che io debbo e voglio fare. Amen.',
    },
  },
  {
    id: 'charity',
    title: { en: 'Act of Love', it: 'Atto di carità', la: 'Actus caritatis' },
    text: {
      la: 'Domine Deus, amo te super omnia et proximum meum propter te, quia tu es summum, infinitum et perfectissimum bonum, omni dilectione dignum. In hac caritate vivere et mori statuo. Amen.',
      en: 'O my God, I love thee above all things, with my whole heart and soul, because thou art all-good and worthy of all love. I love my neighbour as myself for the love of thee. I forgive all who have injured me, and ask pardon of all whom I have injured. Amen.',
      it: 'Mio Dio, ti amo con tutto il cuore sopra ogni cosa, perché sei bene infinito e nostra eterna felicità; e per amor tuo amo il prossimo mio come me stesso, e perdono le offese ricevute. Amen.',
    },
  },
  {
    id: 'contrition',
    title: { en: 'Act of Contrition', it: 'Atto di dolore', la: 'Actus contritionis' },
    text: {
      la: 'Deus meus, ex toto corde paenitet me omnium meorum peccatorum, eaque detestor, quia peccando non solum poenas a te iuste statutas promeritus sum, sed praesertim quia offendi te, summum bonum, ac dignum qui super omnia diligaris. Ideo firmiter propono, adiuvante gratia tua, de cetero me non peccaturum, peccandique occasiones proximas fugiturum. Amen.',
      en: 'O my God, I am heartily sorry for having offended thee, and I detest all my sins, because I dread the loss of heaven and the pains of hell; but most of all because they offend thee, my God, who art all-good and deserving of all my love. I firmly resolve, with the help of thy grace, to confess my sins, to do penance, and to amend my life. Amen.',
      it: 'Mio Dio, mi pento e mi dolgo con tutto il cuore dei miei peccati, perché peccando ho meritato i tuoi castighi, e molto più perché ho offeso te, infinitamente buono e degno di essere amato sopra ogni cosa. Propongo col tuo santo aiuto di non offenderti mai più e di fuggire le occasioni prossime di peccato. Signore, misericordia, perdonami. Amen.',
    },
  },
  {
    id: 'memorare',
    title: { en: 'Memorare', it: 'Ricordati', la: 'Memorare' },
    text: {
      la: 'Memorare, o piissima Virgo Maria, non esse auditum a saeculo, quemquam ad tua currentem praesidia, tua implorantem auxilia, tua petentem suffragia, esse derelictum. Ego tali animatus confidentia, ad te, Virgo virginum, Mater, curro, ad te venio, coram te gemens peccator assisto. Noli, Mater Verbi, verba mea despicere, sed audi propitia et exaudi. Amen.',
      en: 'Remember, O most gracious Virgin Mary, that never was it known that anyone who fled to thy protection, implored thy help, or sought thy intercession, was left unaided. Inspired by this confidence, I fly unto thee, O Virgin of virgins, my Mother; to thee do I come, before thee I stand, sinful and sorrowful. O Mother of the Word Incarnate, despise not my petitions, but in thy mercy hear and answer me. Amen.',
      it: 'Ricordati, o piissima Vergine Maria, che non si è mai udito al mondo che alcuno sia ricorso alla tua protezione, abbia implorato il tuo aiuto, chiesto il tuo soccorso, e sia stato abbandonato. Animato da tale fiducia, a te ricorro, o Madre, Vergine delle vergini; a te vengo e, peccatore pentito, mi presento a te. Non disprezzare, o Madre del Verbo, le mie preghiere, ma ascoltami propizia ed esaudiscimi. Amen.',
    },
  },
  {
    id: 'michael',
    title: { en: 'Prayer to Saint Michael', it: 'Preghiera a San Michele', la: 'Ad Sanctum Michaelem' },
    text: {
      la: 'Sancte Michael Archangele, defende nos in proelio; contra nequitiam et insidias diaboli esto praesidium. Imperet illi Deus, supplices deprecamur: tuque, Princeps militiae caelestis, Satanam aliosque spiritus malignos, qui ad perditionem animarum pervagantur in mundo, divina virtute in infernum detrude. Amen.',
      en: 'Saint Michael the Archangel, defend us in battle; be our protection against the wickedness and snares of the devil. May God rebuke him, we humbly pray; and do thou, O Prince of the heavenly host, by the power of God, thrust into hell Satan and all the evil spirits who prowl about the world seeking the ruin of souls. Amen.',
      it: 'San Michele Arcangelo, difendici nella battaglia; contro la malvagità e le insidie del demonio sii nostro aiuto. Che Dio eserciti su di lui il suo impero, te ne preghiamo supplichevoli; e tu, principe della milizia celeste, con la potenza divina ricaccia nell’inferno Satana e gli altri spiriti maligni, che si aggirano per il mondo a perdizione delle anime. Amen.',
    },
  },
  {
    id: 'angel',
    title: { en: 'Angel of God', it: 'Angelo di Dio', la: 'Angele Dei' },
    text: {
      la: 'Angele Dei, qui custos es mei, me, tibi commissum pietate superna, illumina, custodi, rege et guberna. Amen.',
      en: "Angel of God, my guardian dear, to whom God's love commits me here, ever this day be at my side, to light and guard, to rule and guide. Amen.",
      it: 'Angelo di Dio, che sei il mio custode, illumina, custodisci, reggi e governa me, che ti fui affidato dalla pietà celeste. Amen.',
    },
  },
  {
    id: 'requiem',
    title: { en: 'Eternal Rest', it: "L'eterno riposo", la: 'Requiem aeternam' },
    text: {
      la: 'Requiem aeternam dona eis, Domine, et lux perpetua luceat eis. Requiescant in pace. Amen.',
      en: 'Eternal rest grant unto them, O Lord, and let perpetual light shine upon them. May they rest in peace. Amen.',
      it: "L'eterno riposo dona loro, o Signore, e splenda ad essi la luce perpetua. Riposino in pace. Amen.",
    },
  },
];

/** The four sets of mysteries, each with the passage it comes from. */
export const MYSTERIES = [
  {
    id: 'joyful',
    title: { en: 'Joyful Mysteries', it: 'Misteri gaudiosi', la: 'Mysteria gaudiosa' },
    days: [1, 6],
    items: [
      { en: 'The Annunciation', it: "L'Annunciazione", la: 'Annuntiatio', osis: 'Luke.1.26-Luke.1.38' },
      { en: 'The Visitation', it: 'La Visitazione', la: 'Visitatio', osis: 'Luke.1.39-Luke.1.56' },
      { en: 'The Nativity', it: 'La Natività', la: 'Nativitas', osis: 'Luke.2.1-Luke.2.20' },
      { en: 'The Presentation in the Temple', it: 'La Presentazione al Tempio', la: 'Praesentatio in Templo', osis: 'Luke.2.22-Luke.2.38' },
      { en: 'The Finding in the Temple', it: 'Il ritrovamento nel Tempio', la: 'Inventio in Templo', osis: 'Luke.2.41-Luke.2.52' },
    ],
  },
  {
    id: 'luminous',
    title: { en: 'Luminous Mysteries', it: 'Misteri luminosi', la: 'Mysteria luminosa' },
    days: [4],
    items: [
      { en: 'The Baptism in the Jordan', it: 'Il Battesimo nel Giordano', la: 'Baptisma in Iordane', osis: 'Matt.3.13-Matt.3.17' },
      { en: 'The Wedding at Cana', it: 'Le nozze di Cana', la: 'Nuptiae Canenses', osis: 'John.2.1-John.2.12' },
      { en: 'The Proclamation of the Kingdom', it: "L'annuncio del Regno", la: 'Praedicatio Regni', osis: 'Mark.1.14-Mark.1.15' },
      { en: 'The Transfiguration', it: 'La Trasfigurazione', la: 'Transfiguratio', osis: 'Matt.17.1-Matt.17.8' },
      { en: 'The Institution of the Eucharist', it: "L'istituzione dell'Eucaristia", la: 'Institutio Eucharistiae', osis: 'Matt.26.26-Matt.26.29' },
    ],
  },
  {
    id: 'sorrowful',
    title: { en: 'Sorrowful Mysteries', it: 'Misteri dolorosi', la: 'Mysteria dolorosa' },
    days: [2, 5],
    items: [
      { en: 'The Agony in the Garden', it: "L'agonia nell'orto", la: 'Agonia in horto', osis: 'Matt.26.36-Matt.26.46' },
      { en: 'The Scourging at the Pillar', it: 'La flagellazione', la: 'Flagellatio', osis: 'John.19.1-John.19.1' },
      { en: 'The Crowning with Thorns', it: 'La coronazione di spine', la: 'Coronatio spinis', osis: 'Matt.27.27-Matt.27.31' },
      { en: 'The Carrying of the Cross', it: 'La salita al Calvario', la: 'Baiulatio Crucis', osis: 'Luke.23.26-Luke.23.32' },
      { en: 'The Crucifixion', it: 'La crocifissione e morte', la: 'Crucifixio', osis: 'Luke.23.33-Luke.23.46' },
    ],
  },
  {
    id: 'glorious',
    title: { en: 'Glorious Mysteries', it: 'Misteri gloriosi', la: 'Mysteria gloriosa' },
    days: [0, 3],
    items: [
      { en: 'The Resurrection', it: 'La Risurrezione', la: 'Resurrectio', osis: 'Matt.28.1-Matt.28.10' },
      { en: 'The Ascension', it: "L'Ascensione", la: 'Ascensio', osis: 'Acts.1.6-Acts.1.11' },
      { en: 'The Descent of the Holy Spirit', it: 'La discesa dello Spirito Santo', la: 'Descensus Spiritus Sancti', osis: 'Acts.2.1-Acts.2.13' },
      { en: 'The Assumption of Mary', it: "L'Assunzione di Maria", la: 'Assumptio', osis: 'Luke.1.46-Luke.1.55' },
      { en: 'The Coronation of Mary', it: 'L’incoronazione di Maria', la: 'Coronatio', osis: 'Rev.12.1-Rev.12.1' },
    ],
  },
];

/** An examination of conscience on the commandments, written for this program. */
export const EXAMINATION = [
  {
    title: 'I am the Lord your God: you shall not have strange gods before me',
    osis: 'Exod.20.2-Exod.20.6',
    questions: [
      'Have I given time to God in prayer, or only asked of him when I needed something?',
      'Have I put money, success, comfort or another person in the place of God?',
      'Have I trusted in superstition, horoscopes or fortune-telling?',
      'Have I doubted or denied my faith out of fear of what others think?',
    ],
  },
  {
    title: 'You shall not take the name of the Lord your God in vain',
    osis: 'Exod.20.7-Exod.20.7',
    questions: [
      'Have I used the name of God, of Jesus or of the saints carelessly or in anger?',
      'Have I sworn falsely, or made promises to God and not kept them?',
      'Have I mocked holy things or the faith of others?',
    ],
  },
  {
    title: 'Remember to keep holy the Lord’s day',
    osis: 'Exod.20.8-Exod.20.11',
    questions: [
      'Have I missed Mass on Sunday or a holy day without a serious reason?',
      'Have I been present at Mass without attention, or come late by my own fault?',
      'Have I kept Sunday as a day of rest, for my family and for God?',
    ],
  },
  {
    title: 'Honour your father and your mother',
    osis: 'Exod.20.12-Exod.20.12',
    questions: [
      'Have I been disrespectful or unkind to my parents, or neglected them?',
      'If I have children, have I cared for them and taught them the faith by example?',
      'Have I given due respect to those with rightful authority?',
    ],
  },
  {
    title: 'You shall not kill',
    osis: 'Exod.20.13-Exod.20.13',
    questions: [
      'Have I harmed anyone in body or in spirit, or wished them harm?',
      'Have I held on to anger, hatred or a desire for revenge?',
      'Have I neglected my health, or harmed it with drink, drugs or recklessness?',
      'Have I led someone into sin by my words or example?',
    ],
  },
  {
    title: 'You shall not commit adultery',
    osis: 'Exod.20.14-Exod.20.14',
    questions: [
      'Have I been faithful in thought, word and deed to my state of life?',
      'Have I looked at people as objects, or sought out impure images or words?',
      'Have I respected my own body and the bodies of others?',
    ],
  },
  {
    title: 'You shall not steal',
    osis: 'Exod.20.15-Exod.20.15',
    questions: [
      'Have I taken or kept what belongs to someone else?',
      'Have I cheated in work, school, taxes or trade, or wasted my employer’s time?',
      'Have I been generous with those in need, as far as I could?',
    ],
  },
  {
    title: 'You shall not bear false witness against your neighbour',
    osis: 'Exod.20.16-Exod.20.16',
    questions: [
      'Have I lied, or twisted the truth to my advantage?',
      'Have I spoken ill of others, spread gossip or revealed what I should have kept quiet?',
      'Have I judged others rashly, without knowing the facts?',
    ],
  },
  {
    title: 'You shall not covet your neighbour’s wife',
    osis: 'Exod.20.17-Exod.20.17',
    questions: [
      'Have I let impure desires stay in my mind instead of turning away from them?',
      'Have I guarded my eyes and my heart, online and off?',
    ],
  },
  {
    title: 'You shall not covet your neighbour’s goods',
    osis: 'Exod.20.17-Exod.20.17',
    questions: [
      'Have I been envious of what others have, or sad at their good fortune?',
      'Have I been so attached to things that they have taken my peace or my time for God?',
    ],
  },
];
