document.addEventListener("DOMContentLoaded", () => {
    // === DEVELOPER MODE ===
    let devMode = false;
    let footerData = null;
    let currentX = 500;
    let currentY = 500;
	let currentViewBox = { x: 0, y: 0, w: 1000, h: 1000 };

    function initDevMode() {
        const devBtn = document.getElementById("dev-toggle");
        if (!devBtn) return;

        devBtn.addEventListener("click", () => {
            devMode = !devMode;
            if (devMode) {
                devBtn.textContent = "✓";
                devBtn.classList.add("active");
            } else {
                devBtn.textContent = "X";
                devBtn.classList.remove("active");
            }
            console.log(`%c[DEV] Developer mode ${devMode ? 'ENABLED' : 'DISABLED'}`, 
                        `color: ${devMode ? '#39FF14' : '#FF3131'}; font-weight: bold;`);
        });

        const mapViewport = document.getElementById("map-viewport");
        
        mapViewport.addEventListener("click", (e) => {
            if (!devMode) return;
            if (e.target.closest('.dev-button')) return;

            const svg = document.getElementById("map-svg");
            const rect = svg.getBoundingClientRect();
            const x = Math.round(((e.clientX - rect.left) / rect.width) * 1000);
            const y = Math.round(((e.clientY - rect.top) / rect.height) * 1000);

            console.log(`%c[DEV] Clicked at SVG coords → { x: ${x}, y: ${y} }`, "color: #00F3FF; font-weight: bold;");
            navigator.clipboard.writeText(`{ x: ${x}, y: ${y} }`);
        });

        mapViewport.addEventListener("mousemove", (e) => {
            if (!devMode) return;
            const svg = document.getElementById("map-svg");
            const rect = svg.getBoundingClientRect();
            currentX = Math.round(((e.clientX - rect.left) / rect.width) * 1000);
            currentY = Math.round(((e.clientY - rect.top) / rect.height) * 1000);
        });
    }

    function initMobileOptimizations() {
		// Disable hover effects on touch devices
		if ('ontouchstart' in window) {
			document.documentElement.classList.add('touch-device');
		}
	}
	
	if (typeof MAP_DATA === 'undefined') return;

    const svgMap = document.getElementById("map-svg");
    const poiLayer = document.getElementById("poi-layer");
    const poiListEl = document.getElementById("poi-list");
    const intelContent = document.getElementById("intel-content");
    const clockEl = document.getElementById("clock");
    const newsTicker = document.getElementById("news-ticker");

    let activePoi = null;
    let selectedDistrict = null;
    let tooltip = null;
    let originalPoiPositions = new Map();
    let districtLabels = new Map();

    const init = () => {
        svgMap.innerHTML = '';
        renderDistricts();
        renderPOIs();
        loadFooterData();
        createTooltip();
        initDevMode();		
		updatePoiList();     // renders initial sidebar
		initMobileOptimizations();
    };

    function createTooltip() {
        tooltip = document.createElement("div");
        tooltip.className = "poi-tooltip";
        document.body.appendChild(tooltip);
    }

    function showTooltip(marker, poi) {
        if (!tooltip) return;
        tooltip.innerHTML = `<h4>${poi.name}</h4><p>${poi.desc || 'Classified location.'}</p>`;
        tooltip.classList.add("show");
        const rect = marker.getBoundingClientRect();
        tooltip.style.left = `${rect.left + rect.width / 2}px`;
        tooltip.style.top = `${rect.bottom + 6}px`;
    }

    function hideTooltip() {
        tooltip.classList.remove("show");
    }

    function clearActivePoi() {
        if (!activePoi) return;
        const isLocked = selectedDistrict && (activePoi.region_id === selectedDistrict.id || activePoi.region === selectedDistrict.id);
        if (!isLocked) {
            const marker = document.getElementById(`marker-${activePoi.id}`);
            if (marker) {
                marker.classList.remove('expanded');
                marker.style.backgroundImage = '';
            }
        }
        hideTooltip();
        activePoi = null;
    }

    function activatePoi(poi) {
        hideTooltip();
        const marker = document.getElementById(`marker-${poi.id}`);
        if (!marker) return;
        marker.classList.add('expanded');
        marker.style.backgroundImage = `url(${poi.image})`;
        showTooltip(marker, poi);

        const district = MAP_DATA.districts.find(d => d.id === (poi.region_id || poi.region));
        if (district && !selectedDistrict) {
            handleDistrictHover(district, true);
        }
        activePoi = poi;
    }

    function showDistrictIntel(dist) {
        const statsHtml = Object.entries(dist.stats || {}).map(([k, v]) => 
            `<div class="stat"><span>${k.toUpperCase()}</span><span>${v}</span></div>`
        ).join("");
        intelContent.innerHTML = `
            <h2>${dist.name} <span class="rating-tag r-${dist.rating}">[${dist.rating}]</span></h2>
            <div class="stats-grid">${statsHtml}</div>
        `;
    }

    function renderDistricts() {
        MAP_DATA.districts.forEach(dist => {
            const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
            path.setAttribute("d", dist.path);
            path.setAttribute("class", `district-path rating-${dist.rating}`);
            path.setAttribute("id", dist.id);

            path.addEventListener("mouseenter", () => handleDistrictHover(dist, true));
            path.addEventListener("mouseleave", () => handleDistrictHover(dist, false));
            path.addEventListener("click", (e) => {
                e.stopImmediatePropagation();
                toggleDistrictSelection(dist);
            });

            svgMap.appendChild(path);

            const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
            label.setAttribute("id", `label-${dist.id}`);
            label.setAttribute("x", dist.labelX || 500);
            label.setAttribute("y", dist.labelY || 500);
            label.setAttribute("class", "district-label");
            label.textContent = dist.name.toUpperCase();
            svgMap.appendChild(label);
            districtLabels.set(dist.id, label);
        });

        svgMap.addEventListener("click", () => {
            if (selectedDistrict) resetSelection();
        });
    }

	function toggleDistrictSelection(dist) {
		const alreadySelected = selectedDistrict && selectedDistrict.id === dist.id;
		if (alreadySelected) {
			resetSelection();
			return;
		}

		if (selectedDistrict) resetSelection();

		selectedDistrict = dist;

		const svg = document.getElementById("map-svg");
		const path = document.getElementById(dist.id);
		if (!path) return;

		// Dim other districts (no transition)
		document.querySelectorAll('.district-path').forEach(p => {
			if (p.id !== dist.id) {
				p.style.transition = 'none';
				p.style.opacity = '0.08';
				p.style.pointerEvents = 'none';
			} else {
				p.classList.add('selected');
			}
		});

		// Instant zoom
		const bbox = path.getBBox();
		const padding = 50;
		const vbX = Math.max(0, bbox.x - padding);
		const vbY = Math.max(0, bbox.y - padding);
		const vbW = bbox.width + padding * 2;
		const vbH = bbox.height + padding * 2;

		svg.setAttribute("viewBox", `${vbX} ${vbY} ${vbW} ${vbH}`);

		// Instant POI icons
		document.querySelectorAll('.poi-marker').forEach(marker => {
			const poiId = marker.id.replace('marker-', '');
			const poi = MAP_DATA.pois.find(p => p.id === poiId);
			
			if (poi && poi.region_id === dist.id) {
				marker.classList.add('expanded', 'locked');
				marker.style.transition = 'none';
				marker.style.backgroundImage = `url(${poi.image})`;
				marker.style.opacity = '1';
				marker.style.pointerEvents = 'all';
				marker.style.width = '38px';
				marker.style.height = '38px';
				marker.style.zIndex = '150';

				const posX = poi.coords ? poi.coords.x : poi.x;
				const posY = poi.coords ? poi.coords.y : poi.y;

				const relX = ((posX - vbX) / vbW) * 100;
				const relY = ((posY - vbY) / vbH) * 100;

				marker.style.left = `${relX.toFixed(3)}%`;
				marker.style.top = `${relY.toFixed(3)}%`;
			} else {
				marker.style.transition = 'none';
				marker.style.opacity = '0';
				marker.style.pointerEvents = 'none';
			}
		});

		showDistrictIntel(dist);
		updatePoiList();        // ← Update sidebar
	}

    function resetSelection() {
		if (!selectedDistrict) return;

		const svg = document.getElementById("map-svg");
		svg.setAttribute("viewBox", "0 0 1000 1000");

		document.querySelectorAll('.district-path').forEach(p => {
			p.style.transition = 'none';
			p.style.opacity = '1';
			p.style.pointerEvents = 'all';
			p.classList.remove('selected');
		});

		document.querySelectorAll('.poi-marker').forEach(marker => {
			marker.style.transition = 'none';
			marker.classList.remove('expanded', 'locked');
			marker.style.backgroundImage = '';
			marker.style.width = '';
			marker.style.height = '';
			marker.style.opacity = '1';
			marker.style.pointerEvents = 'all';
			marker.style.zIndex = '';

			const poiId = marker.id.replace('marker-', '');
			const poi = MAP_DATA.pois.find(p => p.id === poiId);
			if (poi) {
				const posX = poi.coords ? poi.coords.x : poi.x;
				const posY = poi.coords ? poi.coords.y : poi.y;
				marker.style.left = `${(posX / 10).toFixed(2)}%`;
				marker.style.top = `${(posY / 10).toFixed(2)}%`;
			}
		});

		selectedDistrict = null;
		intelContent.innerHTML = "Awaiting signal...";
		updatePoiList();        // ← Restore full list
	}

    function updatePoiList() {
		const poiListEl = document.getElementById("poi-list");
		poiListEl.innerHTML = '';

		const poisToShow = selectedDistrict 
			? MAP_DATA.pois.filter(poi => poi.region_id === selectedDistrict.id)
			: MAP_DATA.pois;

		poisToShow.forEach(poi => {
			const listItem = document.createElement("div");
			listItem.className = "poi-list-item";
			listItem.innerText = `> ${poi.name}`;
			
			listItem.addEventListener('mouseenter', () => activatePoi(poi));
			listItem.addEventListener('mouseleave', () => clearActivePoi());

			poiListEl.appendChild(listItem);
		});
	}
	
	function renderPOIs() {
        poiLayer.innerHTML = '';
        poiListEl.innerHTML = '';

        MAP_DATA.pois.forEach(poi => {
            const posX = poi.coords ? poi.coords.x : poi.x;
            const posY = poi.coords ? poi.coords.y : poi.y;
            if (posX === undefined || posY === undefined) return;

            const regId = poi.region_id || poi.region || 'unknown';

            const marker = document.createElement("div");
            marker.className = `poi-marker reg-${regId}`;
            marker.style.left = `${(posX / 10).toFixed(2)}%`;
            marker.style.top = `${(posY / 10).toFixed(2)}%`;
            marker.id = `marker-${poi.id}`;

            marker.addEventListener('mouseenter', () => activatePoi(poi));
            marker.addEventListener('mouseleave', () => clearActivePoi());

            poiLayer.appendChild(marker);

            const listItem = document.createElement("div");
            listItem.className = "poi-list-item";
            listItem.innerText = `> ${poi.name}`;
            listItem.addEventListener('mouseenter', () => activatePoi(poi));
            listItem.addEventListener('mouseleave', () => {
                clearActivePoi();
                if (!selectedDistrict) {
                    const district = MAP_DATA.districts.find(d => d.id === (poi.region_id || poi.region));
                    if (district) handleDistrictHover(district, false);
                }
            });

            poiListEl.appendChild(listItem);
        });
    }

    function handleDistrictHover(dist, isActive) {
        if (selectedDistrict && selectedDistrict.id !== dist.id) return;

        document.querySelectorAll('.district-path').forEach(p => {
            if (p.id === dist.id) p.classList.toggle('active', isActive);
        });

        if (isActive) showDistrictIntel(dist);
        else if (!activePoi && !selectedDistrict) intelContent.innerHTML = "Awaiting signal...";
    }

    function loadFooterData() {
        fetch('footer_data.json')
            .then(response => response.json())
            .then(data => {
                footerData = data;
                initNewsTicker();
                initMarketTicker();
            })
            .catch(() => {
                console.warn("[Footer] Could not load footer_data.json");
                initNewsTickerFallback();
            });
    }

    function initNewsTicker() {
        if (!footerData || !footerData.news || footerData.news.length === 0) {
            initNewsTickerFallback();
            return;
        }

        let tickerText = footerData.news.map(msg => `SHADOWLAND FEED: ${msg}`).join(" // ");
        tickerText = tickerText + " // " + tickerText;

        newsTicker.textContent = tickerText;

        const length = tickerText.length;
        const duration = Math.max(28, Math.floor(length / 3.2));
        newsTicker.style.animationDuration = `${duration}s`;
    }

    function initMarketTicker() {
        const tickerEl = document.getElementById("market-ticker");
        if (!footerData || !footerData.market) return;

        const refresh = () => {
            let html = "";
            footerData.market.entries.forEach(entry => {
                const cls = entry.positive ? "market-change-positive" : "market-change-negative";
                html += `<span>${entry.name}</span> <span class="${cls}">${entry.change}%</span> &nbsp;&nbsp; `;
            });
            tickerEl.innerHTML = html.trim();
        };

        refresh();
        setInterval(refresh, footerData.market.refreshInterval || 7000);
    }

    function initClock() {
        const updateClock = () => {
            if (devMode) {
                clockEl.textContent = `X:${currentX} Y:${currentY}`;
            } else {
                const now = new Date();
                const year = now.getFullYear() + 55;
                const month = String(now.getMonth() + 1).padStart(2, '0');
                const day = String(now.getDate()).padStart(2, '0');
                const time = now.toLocaleTimeString('en-GB');
                clockEl.textContent = `${year}.${month}.${day} // ${time}`;
            }
        };
        setInterval(updateClock, 50);
        updateClock();
    }

    function initNewsTickerFallback() {
        newsTicker.textContent = "SHADOWLAND FEED: STAY IN THE SHADOWS, CHUMMER... // LONE STAR INCREASES PATROLS IN REDMOND";
        newsTicker.style.animationDuration = "32s";
    }

    init();
});