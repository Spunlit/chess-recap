// Font for the card and the video: Windows has Segoe UI; on Linux (the Docker image) Inter is installed.
// FONT_FAMILY picks another installed font.
export const DEFAULT_FONT = process.env.FONT_FAMILY || (process.platform === 'win32' ? 'Segoe UI' : 'Inter');
