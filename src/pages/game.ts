// The game page (index.html): the battle, the city, their music and the pages around them.
// The styles and translated strings come first, so every text made after is translated.
import "../styles/style.css";
import "../styles/city.css";
import "../styles/explore.css";
import "../styles/pause.css";
import "../styles/tutorial.css";
import "../styles/army.css";
import "../game/strings/game";
import "../game/strings/city";
import "../game/strings/tutorial";
import "../game/strings/pause";
import "../game/epic-music"; // adds a tune for every age of the city
import "../core/badges";     // "New badge!" after a score
import { translatePage } from "../core/i18n";
import { startSeen } from "../core/seen";
import { addFooter } from "../core/version";
import { startGame } from "../game/army";
import { startOffline } from "../core/offline";

startGame();
translatePage(document.body);
addFooter();
startSeen();
startOffline();
