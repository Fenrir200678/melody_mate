#pragma once

#include "PluginConfig.h"
#include <array>
#include <cstddef>
#include <vector>

namespace melody {

enum class Track { melody, chords };

struct Note {
    double startPpq = 0.0;
    double endPpq = 0.0;
    int pitch = 0;
    int velocity = 0;
    int channel = 0;
    Track track = Track::melody;
};

struct Sequence {
    double lengthPpq = 0.0;
    bool repeat = false;
    std::vector<Note> notes;
};

struct HostTime {
    bool valid = false;
    bool playing = false;
    bool looping = false;
    double ppq = 0.0;
    double bpm = 0.0;
    double loopStartPpq = 0.0;
    double loopEndPpq = 0.0;
};

struct AuditionRequest {
    Sequence sequence;
    bool nextBar = false;
    int id = 0;
};

class MidiScheduler {
public:
    using Emit = void (*)(void*, int sampleOffset, int channel, int pitch, int velocity);

    void process(const Sequence* sequence, const HostTime& host, int frames, double sampleRate,
                 void* context, Emit emit);
    void requestFlush(bool chaseHeld = false) noexcept { flushRequested_ = true; chaseAfterFlush_ = chaseHeld; }
    unsigned takeActivity() noexcept;

private:
    friend class PlaybackScheduler;

    struct ActivePitch { int channel = 0; int pitch = 0; int count = 0; };
    struct Event { double position; int noteIndex; int velocity; };

    static constexpr std::size_t kMaxNotes = maxNotes;
    static constexpr std::size_t kMaxActive = 16 * 128;
    static constexpr std::size_t kMaxEvents = maxNotes * 2;
    static constexpr int kMaxHostWrapsPerBlock = 64;
    static constexpr int kMaxSequenceSegmentsPerBlock = 64;

    std::array<ActivePitch, kMaxActive> active_{};
    std::array<int, kMaxNotes> activeNoteInstances_{};
    std::array<int, 2> activeTrackInstances_{};
    std::size_t activeCount_ = 0;
    unsigned recentActivity_ = 0;
    const Sequence* sequence_ = nullptr;
    bool wasPlaying_ = false;
    bool haveExpectedPpq_ = false;
    double expectedPpq_ = 0.0;
    bool expectedLooping_ = false;
    double expectedLoopStart_ = 0.0;
    double expectedLoopEnd_ = 0.0;
    bool flushRequested_ = false, chaseAfterFlush_ = false;
    bool pendingLoopWrap_ = false;
    bool pendingReconcile_ = false;

    void flush(int offset, void* context, Emit emit) noexcept;
    void startNote(const Note&, std::size_t, int offset, void* context, Emit emit, int instances = 1) noexcept;
    void endNote(const Note&, std::size_t, int offset, void* context, Emit emit) noexcept;
    void chase(const Sequence* sequence, double ppq, int offset, void* context, Emit emit) noexcept;
    void addPitch(int channel, int pitch, int velocity, int offset, void* context, Emit emit,
                  int instances = 1) noexcept;
    void removePitch(int channel, int pitch, int offset, void* context, Emit emit) noexcept;
    void processSegment(const Sequence* sequence, double start, double end, double ppqPerSample,
                       double baseSamplePosition, int frames, void* context, Emit emit) noexcept;
    void processRange(const Sequence*, const HostTime&, int frames, double sampleRate,
                      double firstSample, double endSample, void* context, Emit emit);
};

class PlaybackScheduler {
public:
    PlaybackScheduler();
    void process(const Sequence* main, const AuditionRequest* request, const HostTime&, int frames,
                 double sampleRate, void* context, MidiScheduler::Emit);
    void requestFlush(bool chaseHeld = false) noexcept { scheduler_.requestFlush(chaseHeld); }
    void stopAudition(int id = 0) noexcept;
    bool auditioning() const noexcept { return auditioning_; }
    bool auditionPending() const noexcept { return pending_ != nullptr; }
    int auditionRequestId() const noexcept { return requestId_; }
    unsigned takeActivity() noexcept { return scheduler_.takeActivity(); }

private:
    MidiScheduler scheduler_;
    Sequence audition_;
    const AuditionRequest* pending_ = nullptr;
    bool pendingStartsNextBlock_ = false;
    bool auditioning_ = false;
    double auditionPpq_ = 0.0;
    int requestId_ = 0;

    void render(const Sequence* main, const HostTime&, int frames, double sampleRate,
                double firstSample, double endSample, void* context, MidiScheduler::Emit);
};

} // namespace melody
