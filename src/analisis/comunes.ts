import { simplificar } from '../modelo/texto.ts';

/** Artículos, preposiciones, pronombres y verbos auxiliares, que en cualquier chat salen los primeros. */
const LISTAS = {
  es: `a al algo alguien algun alguna algunas alguno algunos alli alla ahi ahora ante antes aqui aquel aquella aquellas aquello aquellos asi aun
    aunque bajo bien cada casi como con contra cosa cosas cual cuales cualquier cualquiera cuando cuanta cuantas cuanto cuantos cuya cuyo da dan dar de del
    demas desde despues donde dos durante e el ella ellas ello ellos en entonces entre era eramos eran eras eres es esa esas ese eso esos
    esta estaba estabamos estaban estabas estado estais estamos estan estar estara estas este esto estos estoy estuve estuvo etc fue fueron fui
    fuimos ha habeis haber habia habian han has hasta hay haya he hemos hace hacen hacer haces hacia hago hizo iba iban incluso ir junto la las le les lo los luego
    mas me mi mia mias mientras mio mios mis misma mismas mismo mismos mucha muchas mucho muchos muy nada nadie ni ninguna ninguno ningun no
    nos nosotras nosotros nuestra nuestras nuestro nuestros nunca o os otra otras otro otros para pero poca pocas poco pocos podemos poder podia por porque
    pq pues puede pueden puedes puedo q que quien quienes quiere quieren quieres quiero sabe sabes se sea sean segun ser sera seran si sido siempre siendo sin sino
    sobre sois solo somos son soy su sus suya suyas suyo suyos tal tambien tampoco tan tanta tantas tanto tantos te tendra tendremos tenemos tener
    tenga tengo tenia ti tiene tienen tienes toda todas todavia todo todos tras tu tus tuya tuyo un una unas uno unos usted ustedes va
    vais vamos van vas ver vez voy vosotras vosotros vuestra vuestras vuestro vuestros xq y ya yo`,
  ca: `ab abans aixi aixo alguna algunes algu alguns als alla allo altra altre altres amb aquell aquella aquelles aquells aquest aquesta aquestes
    aquests aqui ara baix be cada cap com despres dels des doncs dues eren esta estan estat estava estem estic ets fa faig fan fas fem fer fins
    gaire gairebe havia hem hi ho i jo la les li llavors lo mateix mateixa meu meva meves meus mes mentre mig molt molta moltes molts ne nosaltres
    nostra nostre nostres nomes on pas per perque pero poc podem poder pot poden potser puc qualsevol quan quant que qui quin quina quines quins sempre sense
    ser sera seu seva seves seus sigui soc som son sota sou tambe tan tant te tenen tenia tenim tenir tens teu teva teves teus tinc tot tota totes
    tots un una unes uns us va vaig vam van vas vosaltres vostra vostre vostres voler vol vols vull es els`,
  en: `about above after again all also am an and any are aren as at be because been before being below between both but by can cannot could couldn
    did didn do does doesn doing don down during each few for from further get getting go going gonna got had hadn has hasn have haven having he her here hers
    herself him himself his how if im in into is isn it its itself just let like ll me more most much must my myself no nor not now of off ok on
    once one only or other our ours ourselves out over own re really same she should shouldn so some such than that the their theirs them themselves then
    there these they this those through to too under until up us ve very was wasn we were weren what when where which while who whom
    why will with won would wouldn yes you your yours yourself yourselves`,
  fr: `ai aie alors apres as au aucun aucune aussi autre autres aux avaient avais avait avant avec avez avoir avons ca car ce ceci cela celle celles
    celui ces cet cette ceux chaque chez comme comment dans de des donc dont du elle elles en encore entre es est et etaient etais etait ete etes etre eu
    fait faire fais faut hier ici il ils je jusque la le les leur leurs lui ma mais me meme memes mes moi moins mon ne ni nos notre nous on ont ou
    par parce pas pendant peu peut peux plus pour pourquoi puis qu quand que quel quelle quelles quels qui quoi sa sans se sera ses si soi sois
    soit sommes son sont sous suis sur ta tandis te tes toi ton toujours tous tout toute toutes tres trop tu un une va vais vas vers veut veux voila vont vos votre
    vous`,
  de: `aber alle allem allen aller alles als also am an ander andere anderen auch auf aus bei beim bin bis bist da dabei dadurch dafur dagegen daher damit
    dann daran darauf darum das dass davon dazu dein deine deinem deinen deiner dem den denn der des deshalb dessen dich die dies diese diesem diesen dieser dieses dir
    doch dort du durch ein eine einem einen einer eines einige er es etwas euch euer eure fur gegen geht gibt habe haben habt haben hast hat hatte hatten hattest hier
    hin hinter ich ihm ihn ihnen ihr ihre ihrem ihren ihrer im immer in ins ist ja jede jedem jeden jeder jedes jetzt kann kannst kein keine
    keinem keinen keiner konnen konnte machen man manche mehr mein meine meinem meinen meiner mich mir mit muss mussen nach nein nicht nichts noch
    nun nur ob oder ohne schon sehr sein seine seinem seinen seiner seit sich sie sind so solche soll sollte sondern uber um und uns unser unsere unter viel vom von
    vor wann war waren warum was weil weiter welche welchem welchen welcher welches wenn wer werde werden wie wieder will wir wird wirst wo wollen
    wurde wurden zu zum zur zwar zwischen`,
  it: `abbiamo ad adesso agli ai al alla alle allo allora altra altre altri altro anche ancora anni avere aveva avete avevo bene c che chi ci
    cio come con contro cosa cosi cui da dagli dai dal dalla dalle dallo degli dei del della delle dello dentro di dopo dove dovere due e ecco ed era erano ero essere fa
    faccio fai fanno fare fatto fino fra gia gli ha hai hanno ho il in io l la le lei li lo loro lui ma mai me meno mi mia mie miei mio molta molte molti
    molto ne negli nei nel nella nelle nello no noi non nostra nostro nulla o ogni ognuno oppure per perche pero piu poco poi possiamo posso prima proprio puo puoi
    qualche qualcosa quale quali quando quanta quanto quella quelle quelli quello questa queste questi questo qui quindi sara se sei sempre senza si sia siamo siete solo sono sopra sotto
    sta stai stanno stata state stati stato sto su sua sue sugli sui sul sulla suo suoi tanto te ti tra tu tua tue tuo tuoi tutta tutte tutti tutto un una uno
    va vai vado vi voi vostra vostro vuoi`,
  pt: `ai ainda alem algum alguma algumas alguns ali antes ao aos apenas apos aquela aquelas aquele aqueles aquilo aqui as assim ate bem boa bom ca cada coisa com como da
    dar das de dela dele deles depois desde dessa desse desta deste deve disso do dos e ela elas ele eles em entao entre era eram essa essas esse esses esta estamos estao estar
    estas estava estavam este estes estou eu faz fazer foi for foram fosse ha isso isto ja la lhe lhes mais mas me mesma mesmo meu meus minha minhas muita muitas muito muitos na
    nada nao nas nem nessa nesse nesta neste ninguem no nos nossa nosso num numa nunca o os ou outra outras outro outros para pela pelas pelo pelos pode podem pois por porque
    posso pouco pra pro qual qualquer quando quanto quase que quem quer sao se sem sempre sendo ser sera seu seus sim so sob sobre somos sou sua suas tambem tao te tem temos tenho ter teu teve
    teus tinha tipo toda todas todo todos tu tua tudo um uma umas uns vai vamos vao vc vcs voce voces vou`,
};

export const IDIOMAS_COMUNES = Object.keys(LISTAS);
const COMUNES = new Set(Object.values(LISTAS).flatMap((lista) => lista.split(/\s+/)));

/** Sin acentos: en un chat se escriben tanto «qué» como «que». */
export const esComun = (palabra: string): boolean => COMUNES.has(simplificar(palabra));
