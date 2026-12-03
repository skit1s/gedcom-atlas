# Kinship Atlas

**[Open the GEDCOM viewer](https://skit1s.github.io/gedcom-atlas/)**

[Русский](README.md) · English

A browser-based GEDCOM and GEDZIP viewer for family relationships, events on a map, sources and photos.

## Open a tree

1. Open the GitHub Pages site, or open `index.html` from a downloaded copy of the project.
2. Choose a `.ged`, `.gedcom` or `.gdz` file. Select **Open an example tree** to explore a fictional family.
3. Choose a starting person or open all branches. **Close relatives** shows the selected person's close family and related households. Open a person's card to see relationships, events and sources.
4. Select a person to highlight links to their parents and children in view. Select the person again to open their card. Select an empty part of the diagram to clear the highlight.

If the GEDCOM file refers to local photos, go to **Materials → Attachments** and select **Choose a photo folder**. A GEDZIP archive can include the photos itself.

A numbered marker shows how many events it covers. Open a marker with several events to see their list. The back arrow in an event card returns to the list for the same marker.

[GEDCOM preparation guide](docs/GEDCOM.en.md) · [Example .ged file](examples/example.ged)

## What is sent

| Action | What the external service receives |
| --- | --- |
| Visiting the GitHub Pages site | GitHub serves site assets and logs the visitor's IP address. |
| Opening the tree, records and attachments | The application reads the GEDCOM file and attachments in the browser. Only language, reading and map preferences are saved. |
| Viewing the map after enabling online map loading | OpenFreeMap receives requests for tiles absent from the bundled map. These requests reveal the area being viewed. |
| Following a Google Maps or Yandex Maps link | The service receives the marker coordinates. Source links also open external sites. |

The map uses the bundled tiles by default. You can turn on **Load map details from the internet** under **What data is sent** or in **Reading settings**. The event card shows the destination site next to each source link. HTTP links carry an unencrypted connection warning. You decide whether to follow them.

[GitHub Pages data collection](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) · [OpenFreeMap privacy policy](https://openfreemap.org/privacy/)

## Publishing and testing

Put the public site files in a dedicated GitHub repository. In `Settings → Pages`, choose `Deploy from a branch`, select the publishing branch and `/ (root)`, then turn on `Enforce HTTPS`.

Prepare the files in a separate folder. Preserve the paths to the HTML, styles, scripts, `assets` folder, guides, fictional example and `.nojekyll` file. Keep personal trees, photos and address exports outside this folder and the repository history. GitHub's web uploader adds selected files regardless of `.gitignore`. Check the file list before committing.

On GitHub Pages, the file is unpacked and parsed in a Web Worker. You can cancel an import, and it stops automatically after one minute. When opening the site directly from disk, the browser runs the import in the tab with the same size and structure checks. To test the worker locally, start a static server from the project folder and visit `http://127.0.0.1:8000/`.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

The Content Security Policy (CSP) in `index.html` allows local scripts and map requests to OpenFreeMap. When reporting an issue, include the browser version and a fictional file that exhibits the issue.

[Configure a GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [Enforce HTTPS](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https) · [Bundled libraries](assets/vendor/NOTICE.md)

## Responsibility for use

The site is provided as is. To the extent permitted by applicable law, you are responsible for your use of the site and its results, the files you choose, your right to use the information in those files, and your use of external services.
