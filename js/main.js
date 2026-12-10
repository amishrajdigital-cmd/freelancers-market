(function () {
  const toggle = document.querySelector(".nav-toggle");
  const links = document.querySelector(".nav-links");

  if (toggle && links) {
    toggle.addEventListener("click", function () {
      const open = links.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  function avatarHTML(initials) {
    return '<div class="avatar" aria-hidden="true">' + initials + "</div>";
  }

  function cardHTML(person) {
    return (
      '<article class="card freelancer-card">' +
      '<div class="freelancer-top">' +
      avatarHTML(person.initials) +
      '<div><strong>' + person.name + "</strong><p>" + person.role + "</p></div>" +
      '<span class="rate">$' + person.rate + '/hr</span>' +
      "</div>" +
      '<p class="muted small">' + person.location + " · ★ " + person.rating.toFixed(1) + " (" + person.jobs + " jobs)</p>" +
      '<div class="tags">' +
      person.skills.slice(0, 3).map(function (s) { return '<span class="tag">' + s + "</span>"; }).join("") +
      "</div>" +
      '<div class="freelancer-bottom">' +
      '<span class="pill ' + (person.availability === "Available now" ? "pill-green" : "pill-amber") + '">' + person.availability + "</span>" +
      '<a class="btn btn-outline btn-sm" href="freelancer.html?id=' + person.id + '">View profile</a>' +
      "</div>" +
      "</article>"
    );
  }

  const featuredGrid = document.getElementById("featured-grid");
  if (featuredGrid && typeof FREELANCERS !== "undefined") {
    featuredGrid.innerHTML = FREELANCERS.filter(function (p) { return p.featured; })
      .slice(0, 3)
      .map(cardHTML)
      .join("");
  }

  const directoryGrid = document.getElementById("directory-grid");
  const categoryBar = document.getElementById("category-bar");
  if (directoryGrid && categoryBar && typeof FREELANCERS !== "undefined") {
    let active = "All";

    function render() {
      const list = FREELANCERS.filter(function (p) {
        return active === "All" || p.category === active;
      });
      directoryGrid.innerHTML = list.length
        ? list.map(cardHTML).join("")
        : '<p class="muted">No freelancers in this category yet.</p>';
    }

    categoryBar.innerHTML = CATEGORIES.map(function (c) {
      return '<button class="chip' + (c === active ? " chip-active" : "") + '" data-category="' + c + '">' + c + "</button>";
    }).join("");

    categoryBar.addEventListener("click", function (e) {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      active = chip.dataset.category;
      categoryBar.querySelectorAll(".chip").forEach(function (c) {
        c.classList.toggle("chip-active", c.dataset.category === active);
      });
      render();
    });

    render();
  }

  const profileRoot = document.getElementById("profile-root");
  if (profileRoot && typeof FREELANCERS !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const person = FREELANCERS.find(function (p) { return p.id === params.get("id"); });

    if (!person) {
      profileRoot.innerHTML =
        '<div class="card center-card"><h2>Profile not found</h2><p class="muted">The freelancer you are looking for does not exist or is no longer listed.</p><a class="btn btn-primary" href="freelancers.html">Back to talent</a></div>';
    } else {
      document.title = person.name + " — " + person.role + " | Freelancers Market";
      profileRoot.innerHTML =
        '<div class="profile-head card">' +
        '<div class="freelancer-top">' +
        avatarHTML(person.initials) +
        "<div><h1>" + person.name + "</h1><p>" + person.role + " · " + person.category + "</p></div>" +
        '<span class="rate">$' + person.rate + "/hr</span>" +
        "</div>" +
        '<div class="profile-meta">' +
        "<span>★ " + person.rating.toFixed(1) + " (" + person.jobs + " jobs)</span>" +
        "<span>📍 " + person.location + "</span>" +
        '<span class="pill ' + (person.availability === "Available now" ? "pill-green" : "pill-amber") + '">' + person.availability + "</span>" +
        "</div></div>" +
        '<div class="profile-body">' +
        '<div class="card"><h2>About</h2><p>' + person.bio + "</p>" +
        '<h2>Skills</h2><div class="tags">' +
        person.skills.map(function (s) { return '<span class="tag">' + s + "</span>"; }).join("") +
        "</div></div>" +
        '<aside class="card"><h2>Work with ' + person.name.split(" ")[0] + "</h2>" +
        '<ul class="check-list"><li>Free to contact</li><li>Escrow-protected payments</li><li>Milestone-based contracts</li></ul>' +
        '<a class="btn btn-primary btn-block" href="contact.html?subject=' + encodeURIComponent(person.name) + '">Contact ' + person.name.split(" ")[0] + "</a>" +
        "</aside></div>";
    }
  }

  const contactForm = document.getElementById("contact-form");
  if (contactForm) {
    const params = new URLSearchParams(window.location.search);
    const subject = params.get("subject");
    if (subject) {
      const messageField = contactForm.querySelector("#message");
      if (messageField && !messageField.value) {
        messageField.value = "Hi, I'd like to discuss a project with " + subject + ".";
      }
    }

    contactForm.addEventListener("submit", function (e) {
      e.preventDefault();
      const note = document.getElementById("form-note");
      contactForm.reset();
      if (note) {
        note.textContent = "Thanks! This demo site does not send messages yet, but your form is wired and ready.";
        note.classList.add("form-note-visible");
      }
    });
  }

  const yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();
})();
