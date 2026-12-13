# Rawer Website

The official landing page for Rawer, built as an independent React + TypeScript workspace with Vite+ and Tailwind CSS.

## Development

```bash
vp -C website dev
```

## Validation

```bash
vp -C website check
vp -C website run build
```

The production output is written to `website/dist` and can be deployed independently from the desktop application.

## Deployment

This workspace is deployed on Vercel as the `rousi/rawer` project, linked to
the `pkc918/Rawer` GitHub repository. `website/vercel.json` pins the Vite build
and the `dist` output directory.

Project settings:

- Set **Root Directory** to `website`.
- Use `main` as the **Production Branch**.
- Keep Git deployments enabled. Pushes to `main` create production
  deployments; pushes to other branches and pull requests create preview
  deployments.
- Keep **Skip deployments when there are no changes to the root directory or
  its dependencies** enabled so unrelated desktop commits do not rebuild the
  website.
