# freelancers-market

A complete static marketing website for **Freelancers Market** — a marketplace connecting businesses with vetted freelance talent.

## Pages

| Page | Purpose |
| --- | --- |
| `index.html` | Landing page with hero, features, how-it-works, featured freelancers, testimonials |
| `freelancers.html` | Talent directory with category filtering (client-side) |
| `freelancer.html` | Freelancer profile, rendered from `?id=` query param |
| `pricing.html` | Plans and FAQ |
| `about.html` | Company story and process |
| `contact.html` | Contact / join form (front-end only, wired for a backend later) |

## Structure

```
css/styles.css   # Single stylesheet, responsive, no framework
js/data.js       # Freelancer dataset (9 profiles) and categories
js/main.js       # Nav toggle, directory filtering, profile rendering, form handler
```

## Run locally

No build step. Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Deploy

Static hosting works out of the box (GitHub Pages, Netlify, Vercel, S3). No environment variables or server required.
