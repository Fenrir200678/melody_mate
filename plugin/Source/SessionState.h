#pragma once
#include <juce_audio_basics/juce_audio_basics.h>
#include "MidiScheduler.h"
#include "PluginConfig.h"
#include <atomic>
#include <mutex>
#include <optional>

namespace melody {
constexpr int protocolVersion = 2;

struct MidiDrag {
    juce::MemoryBlock bytes;
    juce::String filename;
};

struct PreparedState {
    juce::String json, playbackIdentity;
    juce::var document;
    Sequence sequence;
    std::optional<MidiDrag> melodyMidi, chordMidi;
};
std::optional<PreparedState> prepareState(const juce::var&, juce::String& error);

// Each thread owns one slot; only the middle slot crosses the atomic exchange.
template<class Snapshot>
class PlaybackMailbox {
public:
    void publish(Snapshot next) {
        slots[static_cast<std::size_t>(back)] = std::move(next);
        back = middle.exchange(back | dirty, std::memory_order_acq_rel) & mask;
    }
    const Snapshot* acquire(bool* changed = nullptr) noexcept {
        const bool update = (middle.load(std::memory_order_acquire) & dirty) != 0;
        if (update)
            front = middle.exchange(front, std::memory_order_acq_rel) & mask;
        if (changed != nullptr) *changed = update;
        return &slots[static_cast<std::size_t>(front)];
    }
private:
    static constexpr int dirty = 4, mask = 3;
    std::array<Snapshot, 3> slots;
    int front = 0, back = 2;
    std::atomic<int> middle { 1 };
};

class SessionState {
public:
    juce::var read() const;
    bool commit(const juce::var&, int expectedEpoch, juce::String& error);
    bool restore(const void*, int bytes);
    void save(juce::MemoryBlock&) const;
    bool audition(const juce::var& playback, int expectedEpoch, bool nextBar, juce::String& error, int requestId = 0);
    void stopAudition(int requestId = 0);
    std::optional<MidiDrag> midiDrag(Track track) const;
    int generation() const noexcept { return epoch.load(); }
    PlaybackMailbox<Sequence> mailbox;
    PlaybackMailbox<AuditionRequest> auditionMailbox;
private:
    mutable std::mutex mutex;
    std::optional<PreparedState> current;
    std::atomic<int> epoch { 0 };
};
}
