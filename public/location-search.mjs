const normalize = (value) => value.toLocaleLowerCase("id").normalize("NFD")
  .replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();

function getMatches(locations, query) {
  const text = normalize(query);
  if (!text) return locations.filter(({ monitored }) => monitored);

  const words = text.split(" ");
  return locations.flatMap((location) => {
    const name = normalize(location.name);
    const haystack = normalize(`${location.name} ${location.district} ${location.city}`);
    if (!words.every((word) => haystack.includes(word))) return [];
    const rank = name === text ? 0 : name.startsWith(text) ? 1 : name.includes(text) ? 2 : 3;
    return [{ location, rank }];
  }).sort((a, b) => a.rank - b.rank || Number(b.location.monitored) - Number(a.location.monitored)
    || a.location.name.localeCompare(b.location.name, "id"))
    .slice(0, 7).map(({ location }) => location);
}

export function setupLocationSearch(root, locations, onChoose) {
  const input = root.querySelector("input");
  const menu = root.querySelector("#location-menu");
  const list = root.querySelector("#location-results");
  const empty = root.querySelector("#location-empty");
  const status = root.querySelector("#location-status");
  let matches = [];
  let active = -1;

  function setActive(index) {
    active = index;
    [...list.children].forEach((child, i) => child.setAttribute("aria-selected", String(index === i)));
    const option = list.children[index];
    if (option) {
      input.setAttribute("aria-activedescendant", option.id);
      option.scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  }

  function show() {
    matches = getMatches(locations, input.value);
    list.replaceChildren(...matches.map((location, index) => {
      const option = document.createElement("div");
      const title = document.createElement("strong");
      const subtitle = document.createElement("span");
      option.id = `location-option-${index}`;
      option.dataset.index = index;
      option.setAttribute("role", "option");
      option.className = "search-option";
      title.textContent = location.name;
      subtitle.textContent = `${location.district}, ${location.city}${location.monitored ? " · Pantauan" : ""}`;
      option.append(title, subtitle);
      return option;
    }));
    setActive(-1);
    list.hidden = matches.length === 0;
    empty.hidden = matches.length > 0;
    status.textContent = matches.length ? `${matches.length} kelurahan ditampilkan.` : empty.textContent;
    menu.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function close() {
    menu.hidden = true;
    input.setAttribute("aria-expanded", "false");
    setActive(-1);
  }

  function pick(index) {
    const location = matches[index];
    if (!location) return;
    input.value = location.name;
    close();
    onChoose(location);
    status.textContent = location.monitored ? `${location.name} dipilih.` : `${location.name} di luar wilayah pantauan.`;
  }

  input.addEventListener("focus", show);
  input.addEventListener("input", show);
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      if (!menu.hidden) {
        event.preventDefault();
        close();
      }
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (menu.hidden) show();
      if (!matches.length) return;
      const next = event.key === "ArrowDown" ? active + 1 : active < 0 ? matches.length - 1 : active - 1;
      setActive((next + matches.length) % matches.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (menu.hidden) show();
      else pick(active < 0 ? 0 : active);
    }
  });
  list.addEventListener("pointerdown", (event) => event.preventDefault());
  list.addEventListener("click", (event) => {
    const option = event.target.closest("[role='option']");
    if (option) pick(Number(option.dataset.index));
  });

  return {
    add(nearby) {
      locations.push(...nearby);
      if (!menu.hidden) show();
    },
    clear() {
      input.value = "";
      status.textContent = "";
      close();
    },
  };
}
