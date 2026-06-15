document.addEventListener("DOMContentLoaded", () => {
    // DOM Elements
    const searchForm = document.getElementById("search-form");
    const searchTermInput = document.getElementById("search-term");
    const searchLocationInput = document.getElementById("search-location");
    const searchCountrySelect = document.getElementById("search-country");
    const resultsSlider = document.getElementById("results-wanted");
    const resultsCountDisplay = document.getElementById("results-count-display");
    const isRemoteInput = document.getElementById("is-remote");
    const internshipsOnlyInput = document.getElementById("internships-only");
    const targetBrandsOnlyInput = document.getElementById("target-brands-only");
    const submitSearchBtn = document.getElementById("submit-search");
    
    // Clear buttons
    const clearTermBtn = document.getElementById("clear-term");
    const clearLocationBtn = document.getElementById("clear-location");
    
    // States
    const emptyState = document.getElementById("empty-state");
    const loadingState = document.getElementById("loading-state");
    const errorState = document.getElementById("error-state");
    const errorMessage = document.getElementById("error-message");
    const retryBtn = document.getElementById("retry-btn");
    const jobsGrid = document.getElementById("jobs-grid");
    const resultsMetaBar = document.getElementById("results-meta-bar");
    const totalResultsCount = document.getElementById("total-results-count");
    const localFilterInput = document.getElementById("local-filter");
    
    // Modal
    const detailsModal = document.getElementById("details-modal");
    const closeModalBtn = document.getElementById("close-modal");
    const modalTitle = document.getElementById("modal-title");
    const modalCompany = document.getElementById("modal-company");
    const modalLocation = document.getElementById("modal-location");
    const modalSalary = document.getElementById("modal-salary");
    const modalSource = document.getElementById("modal-source");
    const modalDescription = document.getElementById("modal-description");
    const modalApplyLink = document.getElementById("modal-apply-link");
    
    // Track Form in Modal
    const trackForm = document.getElementById("track-form");
    const trackStatusSelect = document.getElementById("track-status");
    const trackNotesInput = document.getElementById("track-notes");
    const submitTrackBtn = document.getElementById("submit-track");
    const trackFeedback = document.getElementById("track-feedback");
    
    // Toast
    const toast = document.getElementById("toast");
    const toastMessage = document.getElementById("toast-message");

    // Preferred Target Brands (Peripherals, hardware, chipmakers, major tech brands)
    const TARGET_BRANDS = [
        "razer", "logitech", "steelseries", "elgato", "corsair", "cooler master", "coolermaster",
        "lenovo", "amd", "nvidia", "nvidea", "focusrite", "samsung", "comfier", "gaomon",
        "edifier", "apple", "microsoft", "windows", "asus", "acer"
    ];

    // Local state
    let loadedJobs = [];
    let trackedJobUrls = JSON.parse(localStorage.getItem("tracked_job_urls") || "[]");
    let currentActiveJob = null;

    // --- Setup Event Listeners ---
    
    // Results wanted slider
    resultsSlider.addEventListener("input", (e) => {
        resultsCountDisplay.textContent = e.target.value;
    });

    // Country select listener to update default location and placeholder
    searchCountrySelect.addEventListener("change", (e) => {
        const country = e.target.value;
        if (country === "USA") {
            if (searchLocationInput.value === "Waterloo, ON" || searchLocationInput.value === "Toronto, ON" || searchLocationInput.value === "") {
                searchLocationInput.value = "New York, NY";
            }
            searchLocationInput.placeholder = "e.g. New York, NY or Remote";
        } else if (country === "Canada") {
            if (searchLocationInput.value === "New York, NY" || searchLocationInput.value === "") {
                searchLocationInput.value = "Waterloo, ON";
            }
            searchLocationInput.placeholder = "e.g. Waterloo, ON or Remote";
        } else if (country === "UK") {
            if (searchLocationInput.value === "Waterloo, ON" || searchLocationInput.value === "Toronto, ON" || searchLocationInput.value === "New York, NY" || searchLocationInput.value === "") {
                searchLocationInput.value = "London";
            }
            searchLocationInput.placeholder = "e.g. London or Remote";
        }
    });

    // Clear inputs
    clearTermBtn.addEventListener("click", () => {
        searchTermInput.value = "";
        searchTermInput.focus();
    });
    
    clearLocationBtn.addEventListener("click", () => {
        searchLocationInput.value = "";
        searchLocationInput.focus();
    });

    // Filter jobs client-side
    localFilterInput.addEventListener("input", updateFilters);
    targetBrandsOnlyInput.addEventListener("change", updateFilters);
    internshipsOnlyInput.addEventListener("change", updateFilters);

    // Close Modal
    closeModalBtn.addEventListener("click", closeModal);
    window.addEventListener("click", (e) => {
        if (e.target === detailsModal) {
            closeModal();
        }
    });

    // Search Form Submit
    searchForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        await executeSearch();
    });

    // Retry Button
    retryBtn.addEventListener("click", async () => {
        await executeSearch();
    });

    // Track Form Submit in Modal
    trackForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!currentActiveJob) return;

        const trackData = {
            title: currentActiveJob.title,
            company: currentActiveJob.company,
            location: currentActiveJob.location,
            source: currentActiveJob.site,
            link: currentActiveJob.job_url || currentActiveJob.job_url_direct,
            status: trackStatusSelect.value,
            notes: trackNotesInput.value.trim()
        };

        await trackJob(trackData);
    });

    // --- Functions ---

    // Execute Scraping Search
    async function executeSearch() {
        // Collect checked sources
        const checkedSources = Array.from(document.querySelectorAll("input[name='sources']:checked"))
            .map(cb => cb.value);

        if (checkedSources.length === 0) {
            showToast("Please select at least one job source", true);
            return;
        }

        // Adjust search query if Internships Only is checked to focus crawler
        let searchTerm = searchTermInput.value.trim();
        if (internshipsOnlyInput.checked) {
            const lowerTerm = searchTerm.toLowerCase();
            if (!lowerTerm.includes("intern") && !lowerTerm.includes("co-op") && !lowerTerm.includes("coop") && !lowerTerm.includes("student")) {
                searchTerm += " intern";
            }
        }

        const payload = {
            search_term: searchTerm,
            location: searchLocationInput.value.trim(),
            site_names: checkedSources,
            results_wanted: parseInt(resultsSlider.value),
            country: searchCountrySelect.value,
            is_remote: isRemoteInput.checked
        };

        // Transition to loading state
        emptyState.classList.add("hidden");
        errorState.classList.add("hidden");
        jobsGrid.classList.add("hidden");
        resultsMetaBar.classList.add("hidden");
        loadingState.classList.remove("hidden");
        
        // Disable search button
        submitSearchBtn.disabled = true;
        submitSearchBtn.querySelector(".btn-text").classList.add("hidden");
        submitSearchBtn.querySelector(".btn-loader").classList.remove("hidden");

        // Animate progressive loading steps
        animateLoadingSteps();

        try {
            const response = await fetch("/api/search", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                throw new Error(data.error || `Server returned status ${response.status}`);
            }

            const jobs = await response.json();
            loadedJobs = jobs;
            
            // Render results
            renderJobs(jobs);
            
        } catch (err) {
            console.error("Search failed:", err);
            errorMessage.textContent = err.message || "Failed to load job listings from server.";
            loadingState.classList.add("hidden");
            errorState.classList.remove("hidden");
        } finally {
            submitSearchBtn.disabled = false;
            submitSearchBtn.querySelector(".btn-text").classList.remove("hidden");
            submitSearchBtn.querySelector(".btn-loader").classList.add("hidden");
        }
    }

    // Simulate progressive scraping logging for user experience
    function animateLoadingSteps() {
        const step1 = document.getElementById("step-1");
        const step2 = document.getElementById("step-2");
        const step3 = document.getElementById("step-3");

        // Reset steps
        step1.className = "step-item active";
        step1.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Initializing playwright...';
        step2.className = "step-item";
        step2.innerHTML = '<i class="fa-solid fa-circle"></i> Bypassing bot protections...';
        step3.className = "step-item";
        step3.innerHTML = '<i class="fa-solid fa-circle"></i> Aggregating and deduplicating...';

        setTimeout(() => {
            if (loadingState.classList.contains("hidden")) return;
            step1.className = "step-item complete";
            step1.innerHTML = '<i class="fa-solid fa-check"></i> Playwright initialized';
            step2.className = "step-item active";
            step2.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Bypassing bot protections...';
        }, 4000);

        setTimeout(() => {
            if (loadingState.classList.contains("hidden")) return;
            step2.className = "step-item complete";
            step2.innerHTML = '<i class="fa-solid fa-check"></i> Protections bypassed successfully';
            step3.className = "step-item active";
            step3.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Aggregating and deduplicating...';
        }, 12000);
    }

    // Render job list cards
    function renderJobs(jobs) {
        loadingState.classList.add("hidden");
        localFilterInput.value = ""; // Clear any previous local filters
        
        if (!jobs || jobs.length === 0) {
            emptyState.classList.remove("hidden");
            emptyState.querySelector("h3").textContent = "No Listings Found";
            emptyState.querySelector("p").textContent = "We couldn't locate any listings matching your search terms. Try widening your keywords, changing the location, or adding more sources.";
            return;
        }

        // Setup results count
        totalResultsCount.textContent = jobs.length;
        resultsMetaBar.classList.remove("hidden");
        jobsGrid.classList.remove("hidden");
        
        jobsGrid.innerHTML = "";
        
        jobs.forEach((job, index) => {
            const card = document.createElement("article");
            card.className = "card-glass job-card";
            card.dataset.index = index;
            
            const link = job.job_url || job.job_url_direct || "#";
            const isTracked = trackedJobUrls.includes(link);
            
            if (isTracked) {
                card.classList.add("card-tracked");
            }
            
            // Check if company matches preferred target brands list
            const companyLower = (job.company || "").toLowerCase();
            const isTargetBrand = TARGET_BRANDS.some(brand => companyLower.includes(brand));
            if (isTargetBrand) {
                card.classList.add("card-preferred-brand");
            }

            // Format Platform Source Tag
            const sourceName = job.site || "unknown";
            
            // Format Date Posted
            let dateDisplay = "Just now";
            if (job.date_posted) {
                if (job.date_posted.includes("T")) {
                    dateDisplay = job.date_posted.split("T")[0];
                } else {
                    dateDisplay = job.date_posted;
                }
            }

            // Format Salary
            let salaryDisplay = "Salary not listed";
            if (job.min_amount) {
                const currency = job.currency || "$";
                const interval = job.interval ? `/${job.interval}` : "/yr";
                if (job.max_amount && job.max_amount !== job.min_amount) {
                    salaryDisplay = `${currency}${job.min_amount.toLocaleString()} - ${currency}${job.max_amount.toLocaleString()}${interval}`;
                } else {
                    salaryDisplay = `${currency}${job.min_amount.toLocaleString()}${interval}`;
                }
            }

            card.innerHTML = `
                <div class="card-header">
                    <div class="card-title-area">
                        <span class="card-company">${escapeHTML(job.company || "Unknown Company")}</span>
                        <h3>${escapeHTML(job.title || "Untitled Position")}</h3>
                    </div>
                    <div class="badge-row">
                        ${isTargetBrand ? '<span class="platform-badge badge-preferred"><i class="fa-solid fa-star"></i> Target Brand</span>' : ''}
                        <span class="platform-badge badge-${sourceName}">${sourceName}</span>
                    </div>
                </div>
                <div class="card-details">
                    <div class="detail-row"><i class="fa-solid fa-location-dot"></i> <span>${escapeHTML(job.location || "Not specified")}</span></div>
                    <div class="detail-row"><i class="fa-solid fa-money-bill-wave"></i> <span class="salary-highlight">${salaryDisplay}</span></div>
                    ${job.is_remote ? '<div class="detail-row"><i class="fa-solid fa-house-laptop"></i> <span>Remote Position</span></div>' : ''}
                </div>
                <div class="card-footer">
                    <span class="post-date"><i class="fa-regular fa-clock"></i> ${dateDisplay}</span>
                    <div class="card-actions">
                        <button class="btn btn-secondary btn-small track-btn ${isTracked ? 'btn-tracked' : ''}">
                            <i class="fa-solid ${isTracked ? 'fa-check' : 'fa-file-export'}"></i> ${isTracked ? 'Tracked' : 'Track'}
                        </button>
                    </div>
                </div>
            `;
            
            // Click listener - click on card (or track button) opens details modal
            card.addEventListener("click", () => {
                openModal(job);
            });
            
            jobsGrid.appendChild(card);
        });

        // Trigger dynamic filters immediately after loading to apply active user filter checkboxes
        updateFilters();
    }

    // Unified client-side filter engine
    function updateFilters() {
        const query = localFilterInput.value.toLowerCase().trim();
        const targetBrandsOnly = targetBrandsOnlyInput.checked;
        const internshipsOnly = internshipsOnlyInput.checked;
        
        const cards = jobsGrid.querySelectorAll(".job-card");
        let visibleCount = 0;

        cards.forEach(card => {
            const index = card.dataset.index;
            const job = loadedJobs[index];
            if (!job) return;

            // 1. Text filter
            const textMatch = !query ||
                (job.title && job.title.toLowerCase().includes(query)) ||
                (job.company && job.company.toLowerCase().includes(query)) ||
                (job.location && job.location.toLowerCase().includes(query));

            // 2. Target Brands filter
            const companyLower = (job.company || "").toLowerCase();
            const isTargetBrand = TARGET_BRANDS.some(brand => companyLower.includes(brand));
            const brandMatch = !targetBrandsOnly || isTargetBrand;

            // 3. Internship/Co-op filter (checks title and description for student/coop/intern/stage terms)
            const titleLower = (job.title || "").toLowerCase();
            const descLower = (job.description || "").toLowerCase();
            const isIntern = titleLower.includes("intern") || 
                             titleLower.includes("co-op") || 
                             titleLower.includes("coop") || 
                             titleLower.includes("student") || 
                             titleLower.includes("stage") ||
                             descLower.includes("internship") ||
                             descLower.includes("co-op placement");
            const internMatch = !internshipsOnly || isIntern;

            if (textMatch && brandMatch && internMatch) {
                card.style.display = "flex";
                visibleCount++;
            } else {
                card.style.display = "none";
            }
        });

        totalResultsCount.textContent = visibleCount;
    }

    // Open Modal
    function openModal(job) {
        currentActiveJob = job;
        
        modalTitle.textContent = job.title || "Untitled Position";
        modalCompany.innerHTML = `<i class="fa-solid fa-building"></i> ${escapeHTML(job.company || "Unknown Company")}`;
        modalLocation.innerHTML = `<i class="fa-solid fa-location-dot"></i> ${escapeHTML(job.location || "Not specified")}`;
        
        // Format Source badge
        modalSource.textContent = job.site || "Direct";
        modalSource.className = `modal-source-badge badge-${job.site || 'unknown'}`;
        
        // Format Salary
        let salaryDisplay = "Salary not listed";
        if (job.min_amount) {
            const currency = job.currency || "$";
            const interval = job.interval ? `/${job.interval}` : "/yr";
            if (job.max_amount && job.max_amount !== job.min_amount) {
                salaryDisplay = `${currency}${job.min_amount.toLocaleString()} - ${currency}${job.max_amount.toLocaleString()}${interval}`;
            } else {
                salaryDisplay = `${currency}${job.min_amount.toLocaleString()}${interval}`;
            }
        }
        modalSalary.innerHTML = `<i class="fa-solid fa-money-bill-wave"></i> ${salaryDisplay}`;
        
        // Set description
        modalDescription.textContent = job.description || "No job description content was scraped for this listing.";
        
        // Link apply button
        const link = job.job_url || job.job_url_direct || "#";
        modalApplyLink.href = link;
        
        // Reset tracking form
        trackNotesInput.value = "";
        trackStatusSelect.value = "Interested";
        trackFeedback.className = "feedback-banner hidden";
        trackFeedback.textContent = "";
        
        // If already tracked, display status but disable re-tracking
        const isTracked = trackedJobUrls.includes(link);
        if (isTracked) {
            submitTrackBtn.disabled = true;
            submitTrackBtn.innerHTML = '<i class="fa-solid fa-check"></i> Already Sync\'d';
            trackFeedback.className = "feedback-banner feedback-success";
            trackFeedback.innerHTML = '<i class="fa-solid fa-circle-check"></i> Already tracked in your Obsidian workspace.';
        } else {
            submitTrackBtn.disabled = false;
            submitTrackBtn.innerHTML = '<span class="btn-text"><i class="fa-solid fa-file-export"></i> Sync to Obsidian</span>';
        }
        
        detailsModal.classList.add("active");
        document.body.style.overflow = "hidden"; // Prevent scrolling behind modal
    }

    // Close Modal
    function closeModal() {
        detailsModal.classList.remove("active");
        document.body.style.overflow = "";
        currentActiveJob = null;
    }

    // Submit Job Tracking to Backend
    async function trackJob(trackData) {
        submitTrackBtn.disabled = true;
        const btnText = submitTrackBtn.querySelector(".btn-text");
        const btnLoader = submitTrackBtn.querySelector(".btn-loader");
        
        if (btnText && btnLoader) {
            btnText.classList.add("hidden");
            btnLoader.classList.remove("hidden");
        }

        try {
            const response = await fetch("/api/track", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(trackData)
            });

            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                throw new Error(data.error || `Server responded with status ${response.status}`);
            }

            const result = await response.json();
            
            if (result.status === "success") {
                // Save to local cached tracked list
                trackedJobUrls.push(trackData.link);
                localStorage.setItem("tracked_job_urls", JSON.stringify(trackedJobUrls));
                
                // Update UI Feedback in Modal
                trackFeedback.className = "feedback-banner feedback-success";
                trackFeedback.innerHTML = `<i class="fa-solid fa-circle-check"></i> ${result.message}`;
                submitTrackBtn.innerHTML = '<i class="fa-solid fa-check"></i> Already Sync\'d';
                
                // Update corresponding job card inside search results list
                updateCardTrackState(trackData.link);
                
                // Show toast
                showToast("Job added to Obsidian Job Tracker!");
            } else if (result.status === "already_tracked") {
                // Also cache locally if we hit this somehow
                if (!trackedJobUrls.includes(trackData.link)) {
                    trackedJobUrls.push(trackData.link);
                    localStorage.setItem("tracked_job_urls", JSON.stringify(trackedJobUrls));
                }
                
                trackFeedback.className = "feedback-banner feedback-warning";
                trackFeedback.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i> ${result.message}`;
                submitTrackBtn.innerHTML = '<i class="fa-solid fa-check"></i> Already Sync\'d';
                
                updateCardTrackState(trackData.link);
                showToast("Already tracked", true);
            }
            
        } catch (err) {
            console.error("Tracking failed:", err);
            trackFeedback.className = "feedback-banner feedback-warning";
            trackFeedback.textContent = `Sync failed: ${err.message || 'Unknown network error'}`;
            submitTrackBtn.disabled = false;
        } finally {
            if (btnText && btnLoader) {
                btnText.classList.remove("hidden");
                btnLoader.classList.add("hidden");
            }
        }
    }

    // Update individual card appearance to tracked state
    function updateCardTrackState(link) {
        const cards = jobsGrid.querySelectorAll(".job-card");
        cards.forEach(card => {
            const index = card.dataset.index;
            const job = loadedJobs[index];
            if (job && (job.job_url === link || job.job_url_direct === link)) {
                card.classList.add("card-tracked");
                const trackBtn = card.querySelector(".track-btn");
                if (trackBtn) {
                    trackBtn.className = "btn btn-secondary btn-small track-btn btn-tracked";
                    trackBtn.innerHTML = '<i class="fa-solid fa-check"></i> Tracked';
                }
            }
        });
    }

    // Toast Notification helper
    function showToast(message, isWarning = false) {
        toastMessage.textContent = message;
        toast.className = "toast";
        
        const icon = toast.querySelector("i");
        if (isWarning) {
            toast.style.borderColor = "var(--color-ziprecruiter)";
            icon.className = "fa-solid fa-circle-exclamation";
            icon.style.color = "var(--color-ziprecruiter)";
        } else {
            toast.style.borderColor = "var(--color-glassdoor)";
            icon.className = "fa-solid fa-circle-check";
            icon.style.color = "var(--color-glassdoor)";
        }
        
        toast.classList.remove("hidden");
        
        setTimeout(() => {
            toast.classList.add("hidden");
        }, 3000);
    }

    // HTML escape utility to prevent XSS
    function escapeHTML(str) {
        if (!str) return "";
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    // --- findYOU Dashboard Extensions ---

    // 1. Tab Navigation Routing
    const tabButtons = document.querySelectorAll(".tab-btn");
    const tabContents = document.querySelectorAll(".tab-content");

    tabButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            const activeTab = btn.dataset.tab;
            
            // Toggle active button
            tabButtons.forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            
            // Toggle active section
            tabContents.forEach(content => {
                if (content.id === `tab-${activeTab}`) {
                    content.classList.remove("hidden");
                    content.classList.add("active");
                } else {
                    content.classList.add("hidden");
                    content.classList.remove("active");
                }
            });

            // If log tab is selected, refresh entries
            if (activeTab === "logs") {
                fetchLogs();
            }
        });
    });

    // 2. Eisenhower Matrix Implementation
    const matrixForm = document.getElementById("matrix-add-form");
    const matrixTitleInput = document.getElementById("matrix-task-title");
    const matrixQuadrantSelect = document.getElementById("matrix-task-quadrant");

    let matrixTasks = JSON.parse(localStorage.getItem("findyou_matrix_tasks") || "[]");

    function renderMatrix() {
        const lists = {
            do: document.getElementById("list-do"),
            schedule: document.getElementById("list-schedule"),
            delegate: document.getElementById("list-delegate"),
            eliminate: document.getElementById("list-eliminate")
        };

        // Clear all lists
        Object.values(lists).forEach(el => {
            if (el) el.innerHTML = "";
        });

        if (matrixTasks.length === 0) {
            // Render basic placeholders if empty
            Object.keys(lists).forEach(quad => {
                const el = lists[quad];
                if (el) {
                    el.innerHTML = '<div class="timeline-empty" style="padding:1rem;font-size:0.8rem;">No active tasks</div>';
                }
            });
        } else {
            matrixTasks.forEach(task => {
                const listEl = lists[task.quadrant];
                if (!listEl) return;

                // Remove placeholder if it was there
                if (listEl.querySelector(".timeline-empty")) {
                    listEl.innerHTML = "";
                }

                const card = document.createElement("div");
                card.className = "task-card";
                card.dataset.id = task.id;

                card.innerHTML = `
                    <span class="task-info">${escapeHTML(task.title)}</span>
                    <div class="task-actions">
                        <button class="task-btn-icon complete-btn" title="Complete task"><i class="fa-solid fa-circle-check"></i></button>
                        <button class="task-btn-icon delete-btn" title="Delete task"><i class="fa-solid fa-trash-can"></i></button>
                    </div>
                `;

                // Add complete/delete event listeners
                card.querySelector(".complete-btn").addEventListener("click", () => {
                    completeMatrixTask(task.id);
                });
                card.querySelector(".delete-btn").addEventListener("click", () => {
                    deleteMatrixTask(task.id);
                });

                listEl.appendChild(card);
            });
        }
    }

    if (matrixForm) {
        matrixForm.addEventListener("submit", (e) => {
            e.preventDefault();
            const title = matrixTitleInput.value.trim();
            const quadrant = matrixQuadrantSelect.value;
            if (!title) return;

            const newTask = {
                id: Date.now().toString(),
                title: title,
                quadrant: quadrant,
                completed: false
            };

            matrixTasks.push(newTask);
            localStorage.setItem("findyou_matrix_tasks", JSON.stringify(matrixTasks));
            matrixTitleInput.value = "";
            renderMatrix();
            showToast("Task added to matrix!");
        });
    }

    function completeMatrixTask(id) {
        const task = matrixTasks.find(t => t.id === id);
        if (task) {
            logTimeBackend("Systems Dev", `Completed Matrix Task: ${task.title}`, "10m");
        }
        deleteMatrixTask(id);
    }

    function deleteMatrixTask(id) {
        matrixTasks = matrixTasks.filter(t => t.id !== id);
        localStorage.setItem("findyou_matrix_tasks", JSON.stringify(matrixTasks));
        renderMatrix();
    }

    // Initialize Eisenhower Matrix render
    renderMatrix();


    // 3. Pomodoro Focus Timer Implementation
    const timerDisplay = document.getElementById("pomodoro-time");
    const timerStatus = document.getElementById("pomodoro-status");
    const startBtn = document.getElementById("pomodoro-start");
    const pauseBtn = document.getElementById("pomodoro-pause");
    const resetBtn = document.getElementById("pomodoro-reset");
    const modeButtons = document.querySelectorAll(".timer-modes button");
    const progressCircle = document.querySelector(".progress-ring__circle");
    
    const pomodoroLogBox = document.getElementById("pomodoro-log-box");
    const pomodoroLogForm = document.getElementById("pomodoro-log-form");
    const pomodoroLogDesc = document.getElementById("pomodoro-log-desc");

    let timerInterval = null;
    let totalSeconds = 25 * 60;
    let secondsLeft = totalSeconds;
    let isTimerRunning = false;
    let currentTimerMode = "focus";

    const circleRadius = 95;
    const circleCircumference = 2 * Math.PI * circleRadius;
    if (progressCircle) {
        progressCircle.style.strokeDasharray = `${circleCircumference} ${circleCircumference}`;
        progressCircle.style.strokeDashoffset = circleCircumference;
    }

    function setProgress(percent) {
        if (!progressCircle) return;
        const offset = circleCircumference - (percent / 100) * circleCircumference;
        progressCircle.style.strokeDashoffset = offset;
    }

    function updateTimerDisplay() {
        const minutes = Math.floor(secondsLeft / 60);
        const seconds = secondsLeft % 60;
        const display = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        if (timerDisplay) {
            timerDisplay.textContent = display;
        }

        document.title = `[${display}] findYOU`;

        const percent = ((totalSeconds - secondsLeft) / totalSeconds) * 100;
        setProgress(percent);
    }

    function selectMode(mode, minutes) {
        clearInterval(timerInterval);
        isTimerRunning = false;
        currentTimerMode = mode;
        totalSeconds = minutes * 60;
        secondsLeft = totalSeconds;
        
        if (timerStatus) {
            if (mode === "focus") {
                timerStatus.textContent = "Focus Session";
            } else if (mode === "short") {
                timerStatus.textContent = "Short Break";
            } else if (mode === "long") {
                timerStatus.textContent = "Long Break";
            }
        }

        modeButtons.forEach(btn => btn.classList.remove("active"));
        const activeBtn = document.getElementById(`mode-${mode}`);
        if (activeBtn) activeBtn.classList.add("active");

        if (startBtn) {
            startBtn.disabled = false;
            startBtn.innerHTML = '<i class="fa-solid fa-play"></i> Start';
        }
        if (pauseBtn) pauseBtn.disabled = true;
        if (pomodoroLogBox) pomodoroLogBox.classList.add("hidden");

        updateTimerDisplay();
    }

    modeButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            const minutes = parseInt(btn.dataset.minutes);
            const mode = btn.id.replace("mode-", "");
            selectMode(mode, minutes);
        });
    });

    if (startBtn) {
        startBtn.addEventListener("click", () => {
            if (isTimerRunning) return;
            isTimerRunning = true;
            startBtn.disabled = true;
            if (pauseBtn) pauseBtn.disabled = false;

            timerInterval = setInterval(() => {
                secondsLeft--;
                updateTimerDisplay();

                if (secondsLeft <= 0) {
                    clearInterval(timerInterval);
                    isTimerRunning = false;
                    startBtn.disabled = false;
                    if (pauseBtn) pauseBtn.disabled = true;
                    
                    playTimerAlarm();
                    
                    if (currentTimerMode === "focus") {
                        showToast("Focus session complete!");
                        if (pomodoroLogBox) pomodoroLogBox.classList.remove("hidden");
                    } else {
                        showToast("Break complete! Ready to focus?");
                    }
                }
            }, 1000);
        });
    }

    if (pauseBtn) {
        pauseBtn.addEventListener("click", () => {
            clearInterval(timerInterval);
            isTimerRunning = false;
            if (startBtn) {
                startBtn.disabled = false;
                startBtn.innerHTML = '<i class="fa-solid fa-play"></i> Resume';
            }
            pauseBtn.disabled = true;
        });
    }

    if (resetBtn) {
        resetBtn.addEventListener("click", () => {
            let mins = 25;
            if (currentTimerMode === "short") mins = 5;
            if (currentTimerMode === "long") mins = 15;
            selectMode(currentTimerMode, mins);
        });
    }

    function playTimerAlarm() {
        try {
            const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            
            osc.type = "sine";
            osc.frequency.setValueAtTime(880, audioCtx.currentTime);
            gain.gain.setValueAtTime(0.5, audioCtx.currentTime);
            
            osc.start();
            osc.stop(audioCtx.currentTime + 0.3);
            
            setTimeout(() => {
                const osc2 = audioCtx.createOscillator();
                const gain2 = audioCtx.createGain();
                osc2.connect(gain2);
                gain2.connect(audioCtx.destination);
                osc2.type = "sine";
                osc2.frequency.setValueAtTime(1200, audioCtx.currentTime);
                gain2.gain.setValueAtTime(0.5, audioCtx.currentTime);
                osc2.start();
                osc2.stop(audioCtx.currentTime + 0.5);
            }, 350);
        } catch (e) {
            console.warn("Web Audio Context blocked or not supported", e);
        }
    }

    if (pomodoroLogForm) {
        pomodoroLogForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const desc = pomodoroLogDesc.value.trim();
            if (!desc) return;

            const success = await logTimeBackend("LeetCode", `Pomodoro Focus: ${desc}`, "25m");
            if (success) {
                if (pomodoroLogBox) pomodoroLogBox.classList.add("hidden");
                showToast("Pomodoro session logged!");
            }
        });
    }


    // 4. Accountability Time Log System
    const manualLogForm = document.getElementById("manual-log-form");
    const logCategorySelect = document.getElementById("log-category");
    const logDurationInput = document.getElementById("log-duration");
    const logDescriptionInput = document.getElementById("log-description");
    const logsContainer = document.getElementById("logs-timeline-container");

    if (manualLogForm) {
        manualLogForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const category = logCategorySelect.value;
            const duration = logDurationInput.value.trim();
            const description = logDescriptionInput.value.trim();

            if (!duration || !description) return;

            const success = await logTimeBackend(category, description, duration);
            if (success) {
                logDurationInput.value = "";
                logDescriptionInput.value = "";
                showToast("Accountability log added!");
                fetchLogs();
            }
        });
    }

    async function logTimeBackend(category, description, duration) {
        try {
            const response = await fetch("/api/log_time", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ category, description, duration })
            });

            if (!response.ok) {
                throw new Error("HTTP error on POST /api/log_time");
            }
            return true;
        } catch (err) {
            console.error("Failed to post time log entry:", err);
            showToast("Failed to write to public log", true);
            return false;
        }
    }

    async function fetchLogs() {
        if (!logsContainer) return;
        
        try {
            const response = await fetch("/api/log_time");
            if (!response.ok) {
                throw new Error("HTTP error on GET /api/log_time");
            }

            const logs = await response.json();
            logsContainer.innerHTML = "";

            if (logs.length === 0) {
                logsContainer.innerHTML = '<div class="timeline-empty">No logged activities found. Add logs above to initialize!</div>';
                return;
            }

            logs.forEach(log => {
                const card = document.createElement("article");
                card.className = "timeline-card";
                
                const categoryLower = (log.category || "").toLowerCase();
                let catClass = "cat-leetcode";
                if (categoryLower.includes("system")) {
                    catClass = "cat-systems";
                } else if (categoryLower.includes("cyber") || categoryLower.includes("sec")) {
                    catClass = "cat-cybersec";
                } else if (categoryLower.includes("hunt") || categoryLower.includes("job")) {
                    catClass = "cat-hunting";
                } else if (categoryLower.includes("design") || categoryLower.includes("creative") || categoryLower.includes("vice")) {
                    catClass = "cat-creative";
                }

                card.innerHTML = `
                    <div class="timeline-main">
                        <div class="timeline-meta">
                            <span class="timeline-date"><i class="fa-regular fa-calendar-days"></i> ${escapeHTML(log.date)}</span>
                            <span class="timeline-cat-badge ${catClass}">${escapeHTML(log.category)}</span>
                        </div>
                        <p class="timeline-desc">${escapeHTML(log.description)}</p>
                    </div>
                    <div class="timeline-dur"><i class="fa-solid fa-hourglass-half"></i> ${escapeHTML(log.duration)}</div>
                `;

                logsContainer.appendChild(card);
            });

        } catch (err) {
            console.error("Failed to retrieve time logs:", err);
            logsContainer.innerHTML = '<div class="timeline-empty" style="color:var(--status-rejected);">Failed to connect and pull public time-log entries from server.</div>';
        }
    }

    // Run first update display on timer
    updateTimerDisplay();
});
