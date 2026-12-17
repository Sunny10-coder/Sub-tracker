# SubMind library design and product spec

## Reference

Keepy’s public preview shows links arranged in visual collections on iPhone and Mac, with Feed and List views alongside them. Its product description emphasizes saving from other apps, sharing lists, and searching by what you remember. The site is a waitlist with product previews. [Keepy](https://usekeepy.com/)

## Product

SubMind opens to the library. A person can capture a URL, organize it in a collection, and retrieve it later from its title, source, or the context they saved with it. Plans, Promos, AI, and the existing Inbox and note workflows remain available from the navigation and the More menu.

| Screen | Behavior |
| --- | --- |
| Collections | A grid of collection covers shows the latest two bookmarks and the real link count. All saved and With reminders are filtered views. New collection creates an empty collection and opens it. |
| Feed | Shows recent saves with their source, available preview image, and a short summary or note. |
| List | Uses compact rows for scanning and opening links. Newest and Title are available in Feed, List, and search results. |
| Collection | Shows bookmarks in one collection. Save a link here to preselect the collection. The move control also allows returning a bookmark to its automatic source collection. |
| Capture | An always-visible field accepts a typed or pasted URL, including shared text containing a link. Continue opens the existing save form for the destination, note, tags, and reminder. Android’s existing share entry point is available from other apps. |
| Search | Matches each search word against the title, URL, collection, category, tags, captured notes, and available analysis. Source and tag filters can narrow the results. |
| Share | Copies a text snapshot of titles and URLs on web and opens the share sheet on mobile. Only the selected collection's links are included. |
| Link details | Keeps the original URL, analysis, tags, notes, and reminder controls accessible. A row also offers quick access to the original page. |

## Design

- Use a navy workspace, lavender selection states, and muted collection gradients. Keep a light theme with the same hierarchy.
- Use an angular-backed collection cover with a readable label, count, and recent previews. If a bookmark has no image, a small source icon and its title identify it.
- Keep the top search field and view labels visible above the content. Use a dock below the scrollable library for capture and a bottom navigation on phones. At desktop widths, move the app navigation to a side rail and give the collection grid three columns.
- Use SubMind branding throughout. The collection covers use saved bookmarks and original interface styling based on the app’s theme.

## Data and states

Existing bookmarks retain their IDs, source categories, manually chosen folders, reminders, and analysis. The UI calls these folders collections. Collection visibility and counts use saved records. The reminders view uses open reminder records. The share action exports a snapshot of titles and URLs. Search uses text matches across fields and existing analysis keywords.

Empty collections keep the save dock visible. Empty searches show how to broaden the query. Failed reads offer a retry. Clipboard failures keep the capture field available for keyboard paste. Duplicate collection names are rejected case-insensitively.

## Acceptance checks

- Open the library on a phone and desktop. Switch between Collections, Feed, and List.
- Create a collection, save a URL into it, reload, and verify the bookmark appears. Move it to another collection and verify both counts.
- Find a bookmark using words from its note and title. Confirm sorting and the reminders view use the saved data.
- Copy a collection and verify only its bookmark titles and URLs are included.
- Open Plans, Promos, AI, and Inbox from their normal navigation.
