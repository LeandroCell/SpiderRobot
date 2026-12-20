// Prüfsumme des Programms, vom Build an diese Stelle der Datei geschrieben. Der Roboter meldet sie als buildId.
const BUILD_ID_OFFSET = 0xb0;
const ESP_IMAGE_MAGIC = 0xe9;

export function readFirmwareBuildId(image) {
  if (image.length < 1024 || image[0] !== ESP_IMAGE_MAGIC) throw new Error('Das ist keine Firmware-Datei');
  return image.subarray(BUILD_ID_OFFSET, BUILD_ID_OFFSET + 8).toString('hex');
}
