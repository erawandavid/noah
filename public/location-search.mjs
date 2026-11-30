const normalize = (value) => value.toLocaleLowerCase("id").normalize("NFD")
  .replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();

function getMatches(locations, query) {
  const text = normalize(query);
  if (!text) return locations.filter(({ monitored }) => monitored);

  const words = text.split(" ");
  return locations.flatMap((location) => {
    const name = normalize(location.name);
    const haystack = normalize([location.name, location.district, location.city, location.address, location.aliases].filter(Boolean).join(" "));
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
  const searchButton = root.querySelector("button");
  let matches = [];
  let active = -1;
  let pending;

  function setActive(index) {
    active = index;
    [...list.children].forEach((child, i) => child.setAttribute("aria-selected", String(index === i)));
    const option = list.children[index];
    if (option) {
      input.setAttribute("aria-activedescendant", option.id);
      option.scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  }

  function show(results = getMatches(locations, input.value), message = "Tekan Enter atau tombol cari untuk mencari nama tempat di Jabodetabek.") {
    matches = results;
    list.replaceChildren(...matches.map((location, index) => {
      const option = document.createElement("div");
      const title = document.createElement("strong");
      const subtitle = document.createElement("span");
      option.id = `location-option-${index}`;
      option.dataset.index = index;
      option.setAttribute("role", "option");
      option.className = "search-option";
      title.textContent = location.name;
      subtitle.textContent = (location.address ?? `${location.district}, ${location.city}`) + (location.monitored ? " · Pantauan" : "");
      option.append(title, subtitle);
      return option;
    }));
    setActive(-1);
    list.hidden = matches.length === 0;
    empty.hidden = matches.length > 0;
    empty.textContent = message;
    status.textContent = matches.length ? `${matches.length} hasil ditampilkan.` : message;
    menu.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function close() {
    pending?.abort();
    pending = undefined;
    searchButton.disabled = false;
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
    status.textContent = `${location.name} dipilih.`;
  }

  async function searchOnline() {
    const query = input.value.trim();
    if (pending || normalize(query).length < 3) return;
    const controller = new AbortController();
    pending = controller;
    searchButton.disabled = true;
    show([], "Mencari nama tempat…");
    try {
      const response = await fetch(`/api/places?${new URLSearchParams({ q: query })}`, { signal: controller.signal });
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const { results } = await response.json();
      if (!controller.signal.aborted) show(results, "Tempat belum ditemukan. Coba nama yang lebih spesifik.");
    } catch {
      if (!controller.signal.aborted) show(getMatches(locations, query), "Pencarian tempat sementara belum tersedia.");
    } finally {
      if (pending === controller) {
        pending = undefined;
        searchButton.disabled = false;
      }
    }
  }

  input.addEventListener("focus", () => { if (menu.hidden) show(); });
  input.addEventListener("input", () => { close(); show(); });
  root.addEventListener("focusout", (event) => {
    if (!root.contains(event.relatedTarget)) close();
  });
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
      if (matches.length) pick(active < 0 ? 0 : active);
      else searchOnline();
    }
  });
  searchButton.addEventListener("click", () => {
    input.focus();
    const local = getMatches(locations, input.value);
    if (local.length) {
      show(local);
      if (local.length === 1) pick(0);
    } else searchOnline();
  });
  list.addEventListener("pointerdown", (event) => event.preventDefault());
  list.addEventListener("click", (event) => {
    const option = event.target.closest("[role='option']");
    if (option) pick(Number(option.dataset.index));
  });

  return {
    add(nearby) {
      locations.push(...nearby);
      if (!menu.hidden && !pending) show();
    },
    clear() {
      input.value = "";
      status.textContent = "";
      close();
    },
  };
}
