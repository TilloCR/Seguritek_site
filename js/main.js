// SEGURITEK - Main JavaScript

document.addEventListener('DOMContentLoaded', function () {

  // Spinner
  const spinner = document.getElementById('spinner');
  if (spinner) {
    window.addEventListener('load', function () {
      spinner.classList.add('hidden');
    });
    setTimeout(function () {
      spinner.classList.add('hidden');
    }, 800);
  }

  // Navbar scroll effect
  const navbar = document.querySelector('.navbar');
  window.addEventListener('scroll', function () {
    if (window.scrollY > 100) {
      navbar.classList.add('scrolled');
    } else {
      navbar.classList.remove('scrolled');
    }
  });

  // Mobile menu toggle
  const menuToggle = document.querySelector('.menu-toggle');
  const navLinks = document.querySelector('.nav-links');

  if (menuToggle && navLinks) {
    menuToggle.addEventListener('click', function () {
      menuToggle.classList.toggle('active');
      navLinks.classList.toggle('open');
    });

    // Close menu on link click
    navLinks.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        menuToggle.classList.remove('active');
        navLinks.classList.remove('open');
      });
    });
  }

  // Hero carousel
  const slides = document.querySelectorAll('.hero-slide');
  const indicators = document.querySelectorAll('.hero-indicators button');
  let currentSlide = 0;
  let slideInterval;

  function goToSlide(index) {
    slides.forEach(function (slide) {
      slide.classList.remove('active');
    });
    indicators.forEach(function (btn) {
      btn.classList.remove('active');
    });
    slides[index].classList.add('active');
    indicators[index].classList.add('active');
    currentSlide = index;
  }

  function nextSlide() {
    var next = (currentSlide + 1) % slides.length;
    goToSlide(next);
  }

  if (slides.length > 0) {
    // Start auto-play
    slideInterval = setInterval(nextSlide, 5000);

    // Click indicators
    indicators.forEach(function (btn, index) {
      btn.addEventListener('click', function () {
        clearInterval(slideInterval);
        goToSlide(index);
        slideInterval = setInterval(nextSlide, 5000);
      });
    });
  }

  // Scroll animations (fade-up)
  const fadeElements = document.querySelectorAll('.fade-up');

  function checkFade() {
    fadeElements.forEach(function (el) {
      var rect = el.getBoundingClientRect();
      var windowHeight = window.innerHeight;
      if (rect.top < windowHeight - 60) {
        el.classList.add('visible');
      }
    });
  }

  if (fadeElements.length > 0) {
    checkFade();
    window.addEventListener('scroll', checkFade);
  }

  // Back to top
  const backToTop = document.querySelector('.back-to-top');

  if (backToTop) {
    window.addEventListener('scroll', function () {
      if (window.scrollY > 400) {
        backToTop.style.display = 'flex';
      } else {
        backToTop.style.display = 'none';
      }
    });

    backToTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // Counter animation
  const statNumbers = document.querySelectorAll('.stat-item h3');

  function animateCounters() {
    statNumbers.forEach(function (el) {
      var target = parseInt(el.getAttribute('data-target'));
      var current = parseInt(el.textContent.replace(/,/g, ''));
      if (isNaN(target)) return;

      var rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight && rect.bottom > 0) {
        if (el.classList.contains('counted')) return;
        el.classList.add('counted');

        var duration = 2000;
        var step = Math.ceil(target / (duration / 16));
        var count = 0;

        function updateCount() {
          count += step;
          if (count >= target) {
            el.textContent = target.toLocaleString();
            return;
          }
          el.textContent = count.toLocaleString();
          requestAnimationFrame(updateCount);
        }

        updateCount();
      }
    });
  }

  if (statNumbers.length > 0) {
    animateCounters();
    window.addEventListener('scroll', animateCounters);
  }

  // Smooth scroll for anchor links
  document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
    anchor.addEventListener('click', function (e) {
      var href = this.getAttribute('href');
      if (href === '#') return;
      e.preventDefault();
      var target = document.querySelector(href);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
      }
    });
  });

});
