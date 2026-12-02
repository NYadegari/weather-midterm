"use strict";

const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const CACHE_MAX_AGE_MS = 30 * 60 * 1000;
const MAX_RECENT = 5;

// weather code 
const WEATHER_CODES = [
  { codes: [0], text: "صاف", icon: "☀️" },
  { codes: [1, 2], text: "کمی ابری", icon: "🌤️" },
  { codes: [3], text: "ابری", icon: "☁️" },
  { codes: [45, 48], text: "مه", icon: "🌫️" },
  { codes: [51, 53, 55, 56, 57], text: "نم نم باران", icon: "🌦️" },
  { codes: [61, 63, 65, 66, 67], text: "باران", icon: "🌧️" },
  { codes: [71, 73, 75, 77], text: "برف", icon: "🌨️" },
  { codes: [80, 81, 82], text: "رگبار باران", icon: "⛈️" },
  { codes: [85, 86], text: "رگبار برف", icon: "❄️" },
  { codes: [95, 96, 99], text: "رعد و برق", icon: "🌩️" },
];

const form = document.getElementById("search-form");
const input = document.getElementById("city-input");
const searchButton = document.getElementById("search-button");
const recentBox = document.getElementById("recent");
const messageBox = document.getElementById("message");
const choicesSection = document.getElementById("choices");
const choicesList = document.getElementById("choices-list");
const currentCard = document.getElementById("current");
const forecastSection = document.getElementById("forecast");
const forecastList = document.getElementById("forecast-list");
const unitButton = document.getElementById("unit-button");

// the unit is saved so it stays after a reload
let unit = localStorage.getItem("unit") === "F" ? "F" : "C";
// what is on screen now, so changing the unit needs no new request
let shown = null;

// gives the text and symbol for a code, or "unknown" if it is not in the table
function describeWeather(code) {
  const entry = WEATHER_CODES.find((item) => item.codes.includes(code));
  return entry || { text: "نامشخص", icon: "❓" };
}

// shows a message in the message box
function showMessage(text, type) {
  messageBox.textContent = text;
  messageBox.className = "message" + (type === "error" ? " error" : "");
  messageBox.hidden = false;
}

// hides the message box
function clearMessage() {
  messageBox.hidden = true;
  messageBox.textContent = "";
}

// disables the search button while we wait
function setBusy(busy) {
  searchButton.disabled = busy;
}

// cache key comes from the coordinates, not from what the user typed
function cacheKey(place) {
  return "weather:" + place.latitude.toFixed(2) + "," + place.longitude.toFixed(2);
}

// reads the saved forecast of a place, or null
function readCache(place) {
  try {
    return JSON.parse(localStorage.getItem(cacheKey(place)));
  } catch (error) {
    return null;
  }
}

// turns Celsius into the chosen unit and adds the symbol
function formatTemp(celsius) {
  const value = unit === "F" ? (celsius * 9) / 5 + 32 : celsius;
  // the hidden mark stops "°C" from flipping in RTL text
  return value.toLocaleString("fa-IR", { maximumFractionDigits: 1 }) + " ‎°" + unit;
}

// writes a number with Persian digits
function formatNumber(value) {
  return value.toLocaleString("fa-IR", { maximumFractionDigits: 1 });
}

// puts the number first and the unit after it, even in RTL text
function withUnit(numberText, unitText) {
  return "⁦" + numberText + " " + unitText + "⁩";
}

// Persian weekday name of a date like "2026-11-12"
function weekdayName(isoDate) {
  return new Date(isoDate).toLocaleDateString("fa-IR", { weekday: "long", timeZone: "UTC" });
}

// finds cities by name; an empty list means nothing was found
async function searchCity(name) {
  const url = GEO_URL + "?name=" + encodeURIComponent(name) + "&count=5&language=fa";
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("geocoding failed");
  }
  const json = await response.json();
  // no "results" field means no city
  return json.results || [];
}

// gets the current weather and 7-day forecast for a place
async function fetchForecast(place) {
  const url =
    FORECAST_URL +
    "?latitude=" + place.latitude +
    "&longitude=" + place.longitude +
    "&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
    "&timezone=auto&forecast_days=7";
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("forecast failed");
  }
  return response.json();
}

// draws the big card and the seven small cards
function render() {
  if (!shown) {
    return;
  }
  const { place, data } = shown;
  const current = data.current;
  const units = data.current_units;
  const info = describeWeather(current.weather_code);

  // one class switches the day/night look
  currentCard.classList.toggle("night", current.is_day === 0);
  // the old-data tag only shows for stale cached data
  document.getElementById("stale-badge").hidden = !shown.stale;

  const cityParts = [place.name, place.country].filter(Boolean);
  document.getElementById("current-city").textContent = cityParts.join("، ");
  document.getElementById("current-desc").textContent = info.text;
  document.getElementById("current-icon").textContent = info.icon;
  document.getElementById("current-temp").textContent = formatTemp(current.temperature_2m);
  document.getElementById("current-feels").textContent = formatTemp(current.apparent_temperature);
  document.getElementById("current-humidity").textContent =
    withUnit(formatNumber(current.relative_humidity_2m), units.relative_humidity_2m);
  document.getElementById("current-wind").textContent =
    withUnit(formatNumber(current.wind_speed_10m), units.wind_speed_10m);
  unitButton.textContent = unit === "C" ? "نمایش به فارنهایت" : "نمایش به سلسیوس";

  // textContent is used so API text is never treated as HTML
  forecastList.textContent = "";
  const daily = data.daily;
  daily.time.forEach((date, i) => {
    const dayInfo = describeWeather(daily.weather_code[i]);
    const card = document.createElement("li");
    // each line is [css class, small label (or null), value]
    const parts = [
      ["day-name", null, i === 0 ? "امروز" : weekdayName(date)],
      ["day-icon", null, dayInfo.icon],
      ["day-desc", null, dayInfo.text],
      ["day-max", "بیشینه", formatTemp(daily.temperature_2m_max[i])],
      ["day-min", "کمینه", formatTemp(daily.temperature_2m_min[i])],
      ["day-rain", "احتمال بارش", formatNumber(daily.precipitation_probability_max[i]) + "٪"],
    ];
    parts.forEach(([className, label, value]) => {
      const line = document.createElement("div");
      line.className = className;
      // the label and the value are separate, so a narrow card can put them on two lines
      if (label) {
        const labelBox = document.createElement("span");
        labelBox.className = "day-label";
        labelBox.textContent = label;
        line.appendChild(labelBox);
      }
      const valueBox = document.createElement("span");
      valueBox.className = "day-value";
      valueBox.textContent = value;
      line.appendChild(valueBox);
      card.appendChild(line);
    });
    forecastList.appendChild(card);
  });

  currentCard.hidden = false;
  forecastSection.hidden = false;
}

// draws the buttons of the last visited cities
function renderRecent() {
  const list = loadRecent();
  recentBox.textContent = "";
  recentBox.hidden = list.length === 0;
  list.forEach((place) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = place.name;
    // no search needed, we already know the city
    button.addEventListener("click", () => {
      choicesSection.hidden = true;
      showWeather(place);
    });
    recentBox.appendChild(button);
  });
}

// lists the matching cities so the user can pick one
function renderChoices(results) {
  choicesList.textContent = "";
  results.forEach((place) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = place.name;
    const small = document.createElement("small");
    small.textContent = [place.admin1, place.country].filter(Boolean).join("، ");
    button.appendChild(small);
    button.addEventListener("click", () => {
      choicesSection.hidden = true;
      showWeather(place);
    });
    item.appendChild(button);
    choicesList.appendChild(item);
  });
  choicesSection.hidden = false;
}

// reads the saved recent cities
function loadRecent() {
  try {
    return JSON.parse(localStorage.getItem("recent")) || [];
  } catch (error) {
    return [];
  }
}

// puts a city first in the recent list (max five, no repeats)
function rememberCity(place) {
  const kept = loadRecent().filter(
    (item) => item.latitude !== place.latitude || item.longitude !== place.longitude
  );
  kept.unshift({
    name: place.name,
    admin1: place.admin1,
    country: place.country,
    latitude: place.latitude,
    longitude: place.longitude,
  });
  localStorage.setItem("recent", JSON.stringify(kept.slice(0, MAX_RECENT)));
  renderRecent();
}

// shows the weather of a place, from cache if it is under 30 minutes old
async function showWeather(place) {
  clearMessage();
  const cached = readCache(place);
  const age = cached ? Date.now() - cached.fetchedAt : Infinity;

  if (cached && age < CACHE_MAX_AGE_MS) {
    const minutes = Math.floor(age / 60000);
    const when = minutes < 1 ? "کمتر از یک دقیقه" : formatNumber(minutes) + " دقیقه";
    shown = { place, data: cached.data };
    render();
    showMessage("این داده از حافظه‌ی موقت آمده و " + when + " پیش گرفته شده است.", "info");
    rememberCity(place);
    return;
  }

  setBusy(true);
  try {
    const data = await fetchForecast(place);
    localStorage.setItem(cacheKey(place), JSON.stringify({ data, fetchedAt: Date.now() }));
    shown = { place, data };
    render();
    rememberCity(place);
  } catch (error) {
    if (cached) {
      // request failed, so show the old copy with the old-data tag
      shown = { place, data: cached.data, stale: true };
      render();
      showMessage("دریافت اطلاعات جدید ممکن نشد. داده‌ی قدیمی نمایش داده می‌شود.", "error");
    } else {
      // nothing to show for this city, so hide the previous city's cards
      shown = null;
      currentCard.hidden = true;
      forecastSection.hidden = true;
      showMessage("دریافت اطلاعات هوا ممکن نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.", "error");
    }
  } finally {
    setBusy(false);
  }
}

// runs when the form is submitted (button or Enter)
async function handleSearch(event) {
  event.preventDefault(); // no page reload
  const name = input.value.trim();
  clearMessage();
  choicesSection.hidden = true;

  if (!name) {
    showMessage("لطفاً نام یک شهر را وارد کنید.", "error");
    return;
  }

  setBusy(true);
  let results;
  try {
    results = await searchCity(name);
  } catch (error) {
    showMessage("جستجوی شهر ممکن نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.", "error");
    setBusy(false);
    return;
  }
  setBusy(false);

  if (results.length === 0) {
    showMessage("شهری با این نام پیدا نشد.", "error");
  } else if (results.length === 1) {
    showWeather(results[0]);
  } else {
    renderChoices(results);
  }
}

// switches between °C and °F without a new request
function toggleUnit() {
  unit = unit === "C" ? "F" : "C";
  localStorage.setItem("unit", unit);
  render();
}

form.addEventListener("submit", handleSearch);
unitButton.addEventListener("click", toggleUnit);
renderRecent();

// after a reload, show the last city again (the cache keeps this cheap)
const lastCity = loadRecent()[0];
if (lastCity) {
  showWeather(lastCity);
}
