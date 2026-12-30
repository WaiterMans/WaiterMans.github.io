"use strict";

(() => {
  const revision = document.querySelector('meta[name="waiterlab-revision"]')?.content || "";
  const videos = new Set(document.querySelectorAll("video"));
  const root = document.documentElement;
  const $ = id => document.getElementById(id);
  const cacheBust = path => path && revision ? `${path}?v=${encodeURIComponent(revision)}` : path;

  function stopOthers(current) {
    videos.forEach(video => {
      if (video !== current) {
        video.pause();
        video.closest(".video-card, .matrix-video-cell")?.classList.remove("is-playing");
      }
    });
  }

  function registerVideo(video, owner) {
    videos.add(video);
    video.addEventListener("play", () => {
      stopOthers(video);
      owner?.classList.add("is-playing");
    });
    video.addEventListener("pause", () => owner?.classList.remove("is-playing"));
  }

  function setError(target, message) {
    if (!target) return;
    const state = document.createElement("p");
    state.className = "loading-state error-state";
    state.textContent = message;
    target.replaceChildren(state);
  }

  function createLazyVideo({ videoPath, posterPath, label, loop = false }) {
    const video = document.createElement("video");
    video.controls = true;
    video.muted = true;
    video.loop = loop;
    video.playsInline = true;
    video.preload = "metadata";
    video.poster = cacheBust(posterPath);
    if (videoPath) video.src = cacheBust(videoPath);
    video.setAttribute("aria-label", label);
    return video;
  }

  function makeVideoCard(entry, type = "real") {
    const title = entry.label || entry.object || entry.shape || entry.id || "Video";
    const card = document.createElement("article");
    card.className = "video-card";
    const frame = document.createElement("div");
    frame.className = "video-card-frame";
    const video = createLazyVideo({
      videoPath: entry.video,
      posterPath: entry.poster,
      label: `${title} video`,
      loop: type === "simulation"
    });
    frame.append(video);
    const details = [];
    if (type === "simulation" && entry.mass_kg !== undefined) details.push(`${Number(entry.mass_kg).toFixed(2)} kg payload`);
    const caption = document.createElement("div");
    caption.className = "video-card-caption";
    const text = document.createElement("div");
    const heading = document.createElement("h4");
    heading.textContent = title;
    if (details.length) {
      const subheading = document.createElement("p");
      subheading.textContent = details.join(" · ");
      text.append(heading, subheading);
    } else {
      text.append(heading);
    }
    caption.append(text);
    card.append(frame, caption);
    registerVideo(video, card);
    return card;
  }

  function makeRobustnessPlotGrid(entries) {
    const grid = document.createElement("div");
    grid.className = "robustness-plot-grid";
    entries.forEach(({ imagePath, alt }) => {
      const figure = document.createElement("figure");
      figure.className = "robustness-plot-card";
      const image = document.createElement("img");
      image.src = cacheBust(imagePath);
      image.alt = alt;
      image.loading = "lazy";
      figure.append(image);
      grid.append(figure);
    });
    return grid;
  }

  function renderRealMatrix(manifest) {
    const target = $("real-matrix");
    if (!target) return;
    const rows = [
      ["snacks", "Snacks"],
      ["box", "Box"],
      ["bottle", "Bottle"],
      ["snacks-box", "Box + snacks"],
      ["box-bottle", "Bottle + box"]
    ];
    const columns = [
      ["ascending", "Stairs up → slope down"],
      ["descending", "Slope up → stairs down"]
    ];
    const entries = Array.isArray(manifest.entries) ? manifest.entries : [];
    const byKey = new Map(entries.map(entry => {
      const id = String(entry.id || "");
      const payload = id.replace(/-(up|down)$/, "");
      const routeName = entry.route || entry.terrain;
      const route = ({
        "stairs-to-slope": "ascending",
        "slope-to-stairs": "descending",
        "stairs_to_slope": "ascending",
        "slope_to_stairs": "descending",
        ascending: "ascending",
        descending: "descending",
        up: "ascending",
        down: "descending"
      })[routeName] || (id.endsWith("-up") ? "ascending" : id.endsWith("-down") ? "descending" : "");
      return [`${payload}-${route}`, entry];
    }));
    target.replaceChildren();
    const corner = document.createElement("div");
    corner.className = "matrix-corner";
    corner.textContent = "Payload";
    target.append(corner);
    columns.forEach(([, english]) => {
      const header = document.createElement("div");
      header.className = "matrix-header";
      header.textContent = english;
      target.append(header);
    });
    rows.forEach(([payload, english]) => {
      const label = document.createElement("div");
      label.className = "matrix-row-label";
      label.textContent = english;
      target.append(label);
      columns.forEach(([route, columnLabel]) => {
        const entry = byKey.get(`${payload}-${route}`);
        const cell = document.createElement("div");
        cell.className = "matrix-video-cell";
        if (!entry) {
          cell.classList.add("is-placeholder");
          cell.textContent = "Pending recording";
          target.append(cell);
          return;
        }
        const video = createLazyVideo({
          videoPath: entry.video,
          posterPath: entry.poster,
          label: `${english}, ${columnLabel}`
        });
        cell.append(video);
        registerVideo(video, cell);
        target.append(cell);
      });
    });
  }

  document.querySelectorAll("video").forEach(video => {
    registerVideo(video, video.closest(".video-card, .matrix-video-cell"));
  });

  const robustnessEntries = new Map();

  function renderRobustness(manifest, source) {
    const target = $("robustness-grid");
    if (!target || !manifest.robustness) return;
    const entries = Array.isArray(manifest.robustness) ? manifest.robustness : [manifest.robustness];
    entries.forEach(entry => {
      const key = `${source || "manifest"}:${entry.id || entry.video || entry.label || "robustness"}`;
      robustnessEntries.set(key, { entry, source });
    });
    const groups = [
      {
        id: "real",
        title: "Real robustness",
        entries: [...robustnessEntries.values()].filter(({ source }) => source === "2real")
      },
      {
        id: "standing",
        title: "Standing robustness",
        entries: [...robustnessEntries.values()].filter(({ source, entry }) => (
          source === "2sim" && !String(entry.id || "").startsWith("walk03-")
        ))
      },
      {
        id: "walking",
        title: "Walking robustness",
        entries: [...robustnessEntries.values()].filter(({ source, entry }) => (
          source === "2sim" && String(entry.id || "").startsWith("walk03-")
        ))
      }
    ];
    target.replaceChildren(...groups.filter(group => group.entries.length).map(group => {
      const row = document.createElement("section");
      row.className = "robustness-row";
      row.dataset.group = group.id;
      const heading = document.createElement("h3");
      heading.className = "robustness-row-heading";
      heading.textContent = group.title;
      const grid = document.createElement("div");
      grid.className = "robustness-row-grid";
      grid.append(...group.entries.map(({ entry }) => makeVideoCard(entry, "robustness")));
      row.append(heading, grid);
      if (group.id === "standing") {
        row.append(makeRobustnessPlotGrid([
          { imagePath: "media/sim2sim/robustness/robustness-torso-push-curves.png", alt: "Standing torso push response curves" },
          { imagePath: "media/sim2sim/robustness/robustness-tray-edge-push-curves.png", alt: "Standing tray-edge push response curves" }
        ]));
      }
      if (group.id === "walking") {
        row.append(makeRobustnessPlotGrid([
          { imagePath: "media/sim2sim/robustness/robustness-walk03-torso-push-curves.png", alt: "Walking torso push response curves" },
          { imagePath: "media/sim2sim/robustness/robustness-walk03-tray-edge-push-curves.png", alt: "Walking tray-edge push response curves" }
        ]));
      }
      return row;
    }));
  }

  function renderSimulation(manifest) {
    const target = $("simulation-grid");
    const entries = Array.isArray(manifest.entries) ? manifest.entries : [];
    if (target) {
      const matrixEntries = entries.filter(entry => (
        typeof entry.shape === "string" && entry.shape.trim() &&
        Number.isFinite(Number(entry.mass_kg)) &&
        typeof entry.video === "string" && entry.video.trim()
      ));
      const completeMatrix = matrixEntries.length === entries.length && matrixEntries.length > 0;
      if (completeMatrix) {
        renderSimulationMatrix(target, matrixEntries);
      } else if (entries.length) {
        target.className = "media-grid";
        target.style.removeProperty("grid-template-columns");
        target.replaceChildren(...entries.map(entry => makeVideoCard(entry, "simulation")));
      } else {
        setError(target, "No current-policy simulation recordings are available.");
      }
    }
  }

  function renderSimulationMatrix(target, entries) {
    const shapeNames = {
      box: "Box",
      cylinder: "Cylinder",
      cone: "Cone",
      "triangular-pyramid": "Triangular pyramid",
      triangular_pyramid: "Triangular pyramid"
    };
    const shapeLabels = new Map();
    entries.forEach(entry => {
      const shape = entry.shape.trim();
      if (!shapeLabels.has(shape)) shapeLabels.set(shape, shapeNames[shape] || entry.label || shape.replaceAll("_", " "));
    });
    const shapes = [...shapeLabels.keys()];
    const masses = [...new Set(entries.map(entry => Number(entry.mass_kg)))].sort((a, b) => a - b);
    const byKey = new Map(entries.map(entry => [`${entry.shape.trim()}-${Number(entry.mass_kg)}`, entry]));
    target.className = "sim-matrix";
    target.style.gridTemplateColumns = `minmax(130px, .65fr) repeat(${masses.length}, minmax(0, 1fr))`;
    target.replaceChildren();

    const corner = document.createElement("div");
    corner.className = "sim-matrix-corner";
    corner.textContent = "Object";
    target.append(corner);
    masses.forEach(mass => {
      const header = document.createElement("div");
      header.className = "sim-matrix-header";
      header.textContent = `${mass.toFixed(2)} kg`;
      target.append(header);
    });

    shapes.forEach(shape => {
      const label = document.createElement("div");
      label.className = "sim-matrix-row-label";
      label.textContent = shapeLabels.get(shape);
      target.append(label);
      masses.forEach(mass => {
        const entry = byKey.get(`${shape}-${mass}`);
        const cell = document.createElement("div");
        cell.className = "sim-matrix-video-cell matrix-video-cell";
        if (!entry) {
          cell.classList.add("is-placeholder");
          cell.textContent = "Pending recording";
          target.append(cell);
          return;
        }
        const title = `${shapeLabels.get(shape)}, ${mass.toFixed(2)} kg`;
        const video = createLazyVideo({
          videoPath: entry.video,
          posterPath: entry.poster,
          label: `${title} simulation`
        });
        cell.append(video);
        if (entry.status && entry.status !== "success") {
          cell.classList.add("has-status");
          const status = document.createElement("span");
          status.className = "sim-matrix-status";
          status.textContent = entry.status === "object_bad_orientation" ? "orientation stop" : entry.status.replaceAll("_", " ");
          status.title = `Recorded status: ${entry.status}`;
          cell.append(status);
        }
        registerVideo(video, cell);
        target.append(cell);
      });
    });
  }

  async function loadManifest(path) {
    const response = await fetch(cacheBust(path), { cache: "no-store" });
    if (!response.ok) throw new Error(`${path} unavailable`);
    return response.json();
  }

  loadManifest("media/real.json")
    .then(manifest => {
      renderRealMatrix(manifest);
      renderRobustness(manifest, "2real");
      root.dataset.realMediaReady = "true";
    })
    .catch(() => {
      setError($("real-matrix"), "The supplied real-robot manifest could not be loaded.");
      setError($("robustness-grid"), "The supplied robustness recording could not be loaded.");
    });

  loadManifest("media/sim2sim.json")
    .then(manifest => {
      renderSimulation(manifest);
      renderRobustness(manifest, "2sim");
      root.dataset.simulationReady = "true";
    })
    .catch(() => {
      setError($("simulation-grid"), "The current-policy simulation manifest could not be loaded.");
    });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) videos.forEach(video => video.pause());
  });
})();
