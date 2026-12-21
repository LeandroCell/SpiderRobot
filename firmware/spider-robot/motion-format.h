#pragma once
// Prüft eine Bewegungsdatei und wandelt sie um. Gleiche Regeln wie in editor/motion.js.
// Liest das JSON selbst: ArduinoJson duldet Schreibweisen, die der Editor ablehnt.

#include <cstddef>
#include <cstdint>
#include <cstring>

static constexpr size_t MAX_MOTION_BYTES = 16 * 1024;
static constexpr size_t SERVO_COUNT = 8;
static constexpr size_t MAX_POSES = 64;
static constexpr size_t MAX_NAME_LENGTH = 40;  // Unicode-Zeichen, je bis zu 4 Byte
static constexpr size_t MAX_FACE_LENGTH = 32;
static constexpr uint32_t MAX_REPEAT = 100;
static constexpr uint32_t MAX_ANGLE = 180;
static constexpr uint32_t MIN_POSE_MS = 20;
static constexpr uint32_t MAX_POSE_MS = 10000;

struct Pose {
  uint8_t angles[SERVO_COUNT];
  uint16_t durationMs;
  char face[MAX_FACE_LENGTH + 1];  // leer = kein Gesicht
};

// Fast 3 KB groß, auf dem Chip nicht als lokale Variable anlegen.
struct Motion {
  char name[MAX_NAME_LENGTH * 4 + 1];
  uint8_t repeat;  // 0 = bis zum Stopp
  uint8_t poseCount;
  Pose poses[MAX_POSES];
};

class MotionReader {
public:
  MotionReader(const char* json, size_t length) : next(json), end(json + length) {}

  bool read(Motion& motion) {
    static const char* const FIELDS[] = {"version", "name", "repeat", "poses"};
    uint32_t seen = 0;
    const bool ok = readObject(FIELDS, seen, [&](size_t field) {
      uint32_t version;
      switch (field) {
        case 0: return readInteger(1, 1, version);
        case 1: return readString(motion.name, sizeof(motion.name)) && isName(motion.name);
        case 2: return readInteger(0, MAX_REPEAT, motion.repeat);
        default: return readPoses(motion);
      }
    });
    skipSpace();
    return ok && seen == 0b1111 && next == end;
  }

private:
  const char* next;
  const char* end;

  void skipSpace() {
    while (next < end && (*next == ' ' || *next == '\t' || *next == '\r' || *next == '\n')) next++;
  }

  bool take(char expected) {
    skipSpace();
    if (next == end || *next != expected) return false;
    next++;
    return true;
  }

  // Ruft readField(Nummer) für jedes Feld auf. Unbekannte und doppelte Felder sind Fehler.
  template <size_t N, typename ReadField>
  bool readObject(const char* const (&fields)[N], uint32_t& seen, ReadField readField) {
    if (!take('{')) return false;
    do {
      char key[16];
      if (!readString(key, sizeof(key)) || !take(':')) return false;
      size_t field = 0;
      while (field < N && strcmp(key, fields[field]) != 0) field++;
      if (field == N || (seen & (1u << field))) return false;
      seen |= 1u << field;
      if (!readField(field)) return false;
    } while (take(','));
    return take('}');
  }

  bool readPoses(Motion& motion) {
    if (!take('[')) return false;
    size_t count = 0;
    do {
      if (count == MAX_POSES || !readPose(motion.poses[count])) return false;
      count++;
    } while (take(','));
    motion.poseCount = count;
    return take(']');
  }

  bool readPose(Pose& pose) {
    static const char* const FIELDS[] = {"angles", "durationMs", "face"};
    pose.face[0] = '\0';
    uint32_t seen = 0;
    const bool ok = readObject(FIELDS, seen, [&](size_t field) {
      switch (field) {
        case 0: return readAngles(pose.angles);
        case 1: return readInteger(MIN_POSE_MS, MAX_POSE_MS, pose.durationMs);
        default: return readString(pose.face, sizeof(pose.face)) && isFaceId(pose.face);
      }
    });
    return ok && (seen & 0b011) == 0b011;
  }

  bool readAngles(uint8_t (&angles)[SERVO_COUNT]) {
    for (size_t i = 0; i < SERVO_COUNT; i++) {
      if (!take(i == 0 ? '[' : ',') || !readInteger(0, MAX_ANGLE, angles[i])) return false;
    }
    return take(']');
  }

  // Nur Ziffern, ohne führende Null. Folgt etwas anderes, scheitert der Aufrufer am nächsten Zeichen.
  template <typename T>
  bool readInteger(uint32_t min, uint32_t max, T& out) {
    skipSpace();
    const char* start = next;
    uint32_t value = 0;
    while (next < end && *next >= '0' && *next <= '9') {
      value = value * 10 + (*next++ - '0');
      if (value > max) return false;
    }
    if (next == start || (*start == '0' && next - start > 1) || value < min) return false;
    out = value;
    return true;
  }

  // Schreibt den Text als UTF-8 mit Nullbyte am Ende. Steuerzeichen sind in keinem Feld erlaubt.
  bool readString(char* out, size_t capacity) {
    if (!take('"')) return false;
    size_t length = 0;
    while (next < end && *next != '"') {
      uint32_t c;
      if (!(*next == '\\' ? readEscape(c) : readUtf8(c)) || c < 0x20 || c == 0x7F) return false;
      char bytes[4];
      const size_t count = encodeUtf8(c, bytes);
      if (length + count >= capacity) return false;
      memcpy(out + length, bytes, count);
      length += count;
    }
    out[length] = '\0';
    return take('"');
  }

  bool readUtf8(uint32_t& c) {
    const uint8_t first = *next++;
    if (first < 0x80) {
      c = first;
      return true;
    }
    const int more = first >= 0xF0 ? 3 : first >= 0xE0 ? 2 : 1;
    if (first < 0xC0 || first > 0xF7 || end - next < more) return false;
    c = first & (0x3F >> more);
    for (int i = 0; i < more; i++) {
      const uint8_t byte = *next++;
      if ((byte & 0xC0) != 0x80) return false;
      c = c << 6 | (byte & 0x3F);
    }
    // Zu lange Schreibweisen, halbe Zeichen (Surrogates) und Werte über Unicode hinaus
    static const uint32_t SMALLEST[] = {0, 0x80, 0x800, 0x10000};
    return c >= SMALLEST[more] && !(c >= 0xD800 && c <= 0xDFFF) && c <= 0x10FFFF;
  }

  bool readEscape(uint32_t& c) {
    if (end - next < 2) return false;
    next++;
    c = *next++;
    if (c == '"' || c == '\\' || c == '/') return true;
    if (c != 'u' || !readHex4(c)) return false;  // \n, \t und andere stehen für Steuerzeichen
    if (c < 0xD800 || c > 0xDFFF) return true;
    uint32_t low;
    if (c > 0xDBFF || end - next < 2 || *next++ != '\\' || *next++ != 'u' || !readHex4(low)) return false;
    if (low < 0xDC00 || low > 0xDFFF) return false;
    c = 0x10000 + ((c - 0xD800) << 10) + (low - 0xDC00);
    return true;
  }

  bool readHex4(uint32_t& value) {
    if (end - next < 4) return false;
    value = 0;
    for (int i = 0; i < 4; i++) {
      const char c = *next++;
      if (c >= '0' && c <= '9') value = value << 4 | (c - '0');
      else if (c >= 'a' && c <= 'f') value = value << 4 | (c - 'a' + 10);
      else if (c >= 'A' && c <= 'F') value = value << 4 | (c - 'A' + 10);
      else return false;
    }
    return true;
  }

  static size_t encodeUtf8(uint32_t c, char (&out)[4]) {
    if (c < 0x80) {
      out[0] = c;
      return 1;
    }
    const size_t count = c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
    for (size_t i = count - 1; i > 0; i--, c >>= 6) out[i] = 0x80 | (c & 0x3F);
    out[0] = (0xF00 >> count) | c;
    return count;
  }

  static bool isName(const char* name) {
    size_t characters = 0;
    for (const char* c = name; *c; c++) characters += (*c & 0xC0) != 0x80;
    return characters >= 1 && characters <= MAX_NAME_LENGTH && name[0] != ' ' && name[strlen(name) - 1] != ' ';
  }

  static bool isFaceId(const char* face) {
    for (const char* c = face; *c; c++) {
      if (!((*c >= 'a' && *c <= 'z') || (*c >= '0' && *c <= '9') || *c == '-' || *c == '_')) return false;
    }
    return face[0] != '\0';
  }
};

// Ganz oder gar nicht: Bei false hat motion keine Posen und darf nicht benutzt werden.
inline bool parseMotion(const char* json, size_t length, Motion& motion) {
  motion.poseCount = 0;
  if (length <= MAX_MOTION_BYTES && MotionReader(json, length).read(motion)) return true;
  motion.poseCount = 0;
  return false;
}
