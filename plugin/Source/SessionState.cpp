#include "SessionState.h"
#include <cmath>

namespace melody {
namespace {
bool numeric(const juce::var& value) { return value.isInt() || value.isInt64() || value.isDouble(); }
bool inRange(const juce::var& value, double low, double high, bool integer = false) {
    if (!numeric(value)) return false;
    const auto number = static_cast<double>(value);
    return std::isfinite(number) && number >= low && number <= high && (!integer || number == std::floor(number));
}
juce::var property(const juce::var& object, const char* name) { return object.getProperty(name, {}); }

juce::var documentOutput(const juce::var& document) {
    return property(property(document, "session"), "output");
}

bool routingChanged(const juce::var& previous, const juce::var& next) {
    const auto before = documentOutput(previous);
    const auto after = documentOutput(next);
    for (const auto* key : {"enabled", "melodyChannel", "chordsChannel"})
        if (property(before, key) != property(after, key)) return true;
    return false;
}

bool prepareSequence(const juce::var& playback, const juce::var& output, Sequence& sequence, juce::String& error) {
    const auto enabled = property(output, "enabled");
    const auto melodyChannel = property(output, "melodyChannel"), chordsChannel = property(output, "chordsChannel");
    if (!enabled.isBool() || !inRange(melodyChannel, 0, 16, true) || !inRange(chordsChannel, 0, 16, true))
        return false;
    const auto length = property(playback, "lengthPpq");
    const auto repeat = property(playback, "repeat");
    if (!inRange(length, 0.25, 4096) || !repeat.isBool()) return false;
    sequence.lengthPpq = static_cast<double>(length);
    sequence.repeat = static_cast<bool>(repeat);
    const auto noteArray = property(playback, "notes");
    const auto* notes = noteArray.getArray();
    if (notes == nullptr || notes->size() > maxNotes) return false;
    sequence.notes.reserve(static_cast<std::size_t>(notes->size()));
    for (const auto& note : *notes) {
        const auto start = property(note, "startPpq"), end = property(note, "endPpq");
        const auto pitch = property(note, "pitch"), velocity = property(note, "velocity"), channel = property(note, "channel");
        const auto track = property(note, "track").toString();
        if (!inRange(start, 0, sequence.lengthPpq) || !inRange(end, 0, sequence.lengthPpq)
            || static_cast<double>(end) <= static_cast<double>(start) || !inRange(pitch, 0, 127, true)
            || !inRange(velocity, 1, 127, true) || !inRange(channel, 1, 16, true)
            || (track != "melody" && track != "chords")) return false;
        const auto trackId = track == "melody" ? Track::melody : Track::chords;
        const int assignedChannel = static_cast<int>(trackId == Track::melody ? melodyChannel : chordsChannel);
        if (!static_cast<bool>(enabled) || assignedChannel == 0 || static_cast<int>(channel) != assignedChannel) {
            error = "Playback channel does not match track routing";
            return false;
        }
        sequence.notes.push_back({ static_cast<double>(start), static_cast<double>(end), static_cast<int>(pitch),
                                   static_cast<int>(velocity), static_cast<int>(channel), trackId });
    }
    return true;
}

bool prepareMidi(const juce::var& encoded, const juce::var& fileName, std::optional<MidiDrag>& drag) {
    if (!encoded.isString() || !fileName.isString()) return false;
    MidiDrag asset;
    asset.filename = fileName.toString();
    if (!asset.filename.endsWith(".mid") || asset.filename.length() > 180
        || asset.filename.containsAnyOf("/\\:") || asset.filename != juce::File::createLegalFileName(asset.filename))
        return false;
    {
        juce::MemoryOutputStream decoded(asset.bytes, false);
        if (!juce::Base64::convertFromBase64(decoded, encoded.toString())) return false;
        decoded.flush();
    }
    if (asset.bytes.getSize() < 14) return false;
    juce::MemoryInputStream stream(asset.bytes, false);
    juce::MidiFile file;
    if (!file.readFrom(stream) || file.getNumTracks() != 1 || file.getTimeFormat() <= 0) return false;
    const auto* track = file.getTrack(0);
    for (int i = 0; i < track->getNumEvents(); ++i) {
        if (!track->getEventPointer(i)->message.isNoteOn()) continue;
        drag = std::move(asset);
        break;
    }
    return true;
}
}

std::optional<PreparedState> prepareState(const juce::var& document, juce::String& error) {
    error = "Invalid or unsupported plugin state";
    if (!document.isObject() || !inRange(property(document, "version"), protocolVersion, protocolVersion)) return {};
    PreparedState next;
    next.document = document;
    next.json = juce::JSON::toString(document, true);
    if (next.json.getNumBytesAsUTF8() > maxStateBytes) { error = "Plugin state exceeds 8 MiB"; return {}; }
    const auto session = property(document, "session");
    for (const auto* name : { "project", "melody", "harmony", "rhythm", "takes", "output" })
        if (!property(session, name).isObject()) return {};
    const auto output = property(session, "output");
    const auto playback = property(document, "playback");
    const auto repeat = property(output, "repeat");
    if (!repeat.isBool() || !prepareSequence(playback, output, next.sequence, error)
        || next.sequence.repeat != static_cast<bool>(repeat)) return {};
    next.playbackIdentity = juce::JSON::toString(playback, true);

    const auto filename = property(document, "filename");
    const auto& properties = document.getDynamicObject()->getProperties();
    const bool separateChords = properties.contains("chordMidiBase64") || properties.contains("chordFilename");
    const bool legacyChordFile = !separateChords && filename.toString().endsWithIgnoreCase("_Chords.mid");
    auto& primary = legacyChordFile ? next.chordMidi : next.melodyMidi;
    if (!prepareMidi(property(document, "midiBase64"), filename, primary)) return {};
    if (separateChords && !prepareMidi(property(document, "chordMidiBase64"), property(document, "chordFilename"),
                                      next.chordMidi)) return {};
    error.clear();
    return next;
}

juce::var SessionState::read() const {
    const std::lock_guard<std::mutex> lock(mutex);
    auto* object = new juce::DynamicObject();
    object->setProperty("epoch", epoch.load());
    object->setProperty("document", current ? current->document : juce::var());
    return object;
}
bool SessionState::commit(const juce::var& document, int expectedEpoch, juce::String& error) {
    auto next = prepareState(document, error);
    if (!next) return false;
    const std::lock_guard<std::mutex> lock(mutex);
    if (expectedEpoch != epoch.load()) { error = "DAW state changed; reopen the editor to reload it"; return false; }
    if (!current || current->playbackIdentity != next->playbackIdentity) mailbox.publish(std::move(next->sequence));
    if (current && routingChanged(current->document, document)) auditionMailbox.publish({});
    current = std::move(next);
    return true;
}
bool SessionState::restore(const void* data, int bytes) {
    if (bytes <= 0 || bytes > maxStateBytes || data == nullptr) return false;
    const auto json = juce::String::fromUTF8(static_cast<const char*>(data), bytes);
    const auto document = juce::JSON::parse(json);
    if (document.isObject() && inRange(property(document, "version"), protocolVersion, protocolVersion)
        && property(document, "empty").isBool() && static_cast<bool>(property(document, "empty"))) {
        const std::lock_guard<std::mutex> lock(mutex);
        mailbox.publish({});
        auditionMailbox.publish({});
        current.reset();
        ++epoch;
        return true;
    }
    juce::String error;
    auto next = prepareState(document, error);
    if (!next) return false;
    const std::lock_guard<std::mutex> lock(mutex);
    if (!current || current->playbackIdentity != next->playbackIdentity) mailbox.publish(std::move(next->sequence));
    auditionMailbox.publish({});
    current = std::move(next);
    ++epoch;
    return true;
}
void SessionState::save(juce::MemoryBlock& result) const {
    const std::lock_guard<std::mutex> lock(mutex);
    result.reset();
    if (current) result.append(current->json.toRawUTF8(), current->json.getNumBytesAsUTF8());
    else {
        const juce::String empty = "{\"version\":" + juce::String(protocolVersion) + ",\"empty\":true}";
        result.append(empty.toRawUTF8(), empty.getNumBytesAsUTF8());
    }
}
bool SessionState::audition(const juce::var& playback, int expectedEpoch, bool nextBar, juce::String& error,
                            int requestId) {
    const std::lock_guard<std::mutex> lock(mutex);
    if (expectedEpoch != epoch.load()) { error = "DAW state changed; reopen the editor to reload it"; return false; }
    if (!current) { error = "Load a project before auditioning a take"; return false; }
    const auto output = documentOutput(current->document);
    Sequence sequence;
    error = "Invalid take audition";
    if (!prepareSequence(playback, output, sequence, error)) return false;
    if (sequence.notes.empty()) { error = "This take has no routed MIDI notes"; return false; }
    auditionMailbox.publish({ std::move(sequence), nextBar, requestId });
    error.clear();
    return true;
}
void SessionState::stopAudition(int requestId) {
    const std::lock_guard<std::mutex> lock(mutex);
    auditionMailbox.publish({ {}, false, requestId });
}
std::optional<MidiDrag> SessionState::midiDrag(Track track) const {
    const std::lock_guard<std::mutex> lock(mutex);
    if (!current) return {};
    return track == Track::melody ? current->melodyMidi : current->chordMidi;
}
}
