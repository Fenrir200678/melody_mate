#include "MidiScheduler.h"

#include <algorithm>
#include <cmath>
#include <limits>

namespace melody {
namespace {
constexpr double kEpsilon = 1.0e-9;

bool usable(const Note& note) noexcept {
    return std::isfinite(note.startPpq) && std::isfinite(note.endPpq) &&
           note.endPpq > note.startPpq && note.pitch >= 0 && note.pitch <= 127 &&
           note.velocity > 0 && note.velocity <= 127 && note.channel >= 1 && note.channel <= 16 &&
           (note.track == Track::melody || note.track == Track::chords);
}

double normalizedPpq(double ppq, bool looping, double loopStart, double loopEnd) noexcept {
    if (!looping || !std::isfinite(loopStart) || !std::isfinite(loopEnd) || loopEnd <= loopStart)
        return ppq;
    const double length = loopEnd - loopStart;
    if (!std::isfinite(length) || length <= 0.0) return ppq;
    if (ppq < loopStart) return ppq;
    if (ppq >= loopEnd) {
        double wrapped = std::fmod(ppq - loopStart, length);
        if (wrapped < 0.0) wrapped += length;
        return loopStart + wrapped;
    }
    return ppq;
}

int eventOffset(double samplePosition, int frames) noexcept {
    if (frames <= 0) return 0;
    const double last = static_cast<double>(frames - 1);
    if (samplePosition >= last) return frames - 1;
    return std::max(0, static_cast<int>(std::ceil(samplePosition - kEpsilon)));
}

double advancePpq(double ppq, double amount, bool looping, double loopStart, double loopEnd) noexcept {
    if (!looping || loopEnd <= loopStart) return ppq + amount;
    const double toEnd = loopEnd - ppq;
    if (amount < toEnd - kEpsilon) return ppq + amount;
    const double afterWrap = std::max(0.0, amount - toEnd);
    const double loopLength = loopEnd - loopStart;
    double remainder = std::fmod(afterWrap, loopLength);
    if (remainder < 0.0) remainder += loopLength;
    return loopStart + remainder;
}

bool validLoop(const HostTime& host) noexcept {
    const double length = host.loopEndPpq - host.loopStartPpq;
    return host.looping && std::isfinite(host.loopStartPpq) && std::isfinite(host.loopEndPpq) &&
           std::isfinite(length) && length > 0.0;
}

bool canPlay(const HostTime& host, double ppqPerSample, double blockPpq) noexcept {
    return host.valid && host.playing && std::isfinite(host.ppq) && std::isfinite(host.bpm) && host.bpm > 0.0 &&
           std::isfinite(ppqPerSample) && ppqPerSample > 0.0 && std::isfinite(blockPpq) &&
           std::isfinite(host.ppq + blockPpq);
}

double nextBarDistance(const HostTime& host) noexcept {
    const auto distance = [](double ppq) {
        constexpr double barLength = 4.0;
        const double next = std::ceil((ppq - kEpsilon) / barLength) * barLength;
        return std::max(0.0, next - ppq);
    };
    if (!validLoop(host)) return distance(host.ppq);

    const double current = normalizedPpq(host.ppq, true, host.loopStartPpq, host.loopEndPpq);
    const double toBar = distance(current);
    const double toWrap = host.loopEndPpq - current;
    if (toBar < toWrap - kEpsilon) return toBar;
    const double afterWrap = distance(host.loopStartPpq);
    if (afterWrap < host.loopEndPpq - host.loopStartPpq - kEpsilon) return toWrap + afterWrap;
    return std::numeric_limits<double>::infinity();
}
} // namespace

void MidiScheduler::flush(int offset, void* context, Emit emit) noexcept {
    if (emit != nullptr) {
        for (std::size_t i = 0; i < activeCount_; ++i)
            emit(context, offset, active_[i].channel, active_[i].pitch, 0);
    }
    activeCount_ = 0;
    activeNoteInstances_.fill(0);
    activeTrackInstances_.fill(0);
}

unsigned MidiScheduler::takeActivity() noexcept {
    unsigned activity = recentActivity_;
    for (std::size_t track = 0; track < activeTrackInstances_.size(); ++track)
        if (activeTrackInstances_[track] > 0) activity |= 1u << track;
    recentActivity_ = 0;
    return activity;
}

void MidiScheduler::startNote(const Note& note, std::size_t index, int offset,
                              void* context, Emit emit, int instances) noexcept {
    const auto track = static_cast<std::size_t>(note.track);
    activeNoteInstances_[index] += instances;
    activeTrackInstances_[track] += instances;
    recentActivity_ |= 1u << track;
    addPitch(note.channel, note.pitch, note.velocity, offset, context, emit, instances);
}

void MidiScheduler::endNote(const Note& note, std::size_t index, int offset,
                            void* context, Emit emit) noexcept {
    // An edge at the chase position may belong to a note that has already ended.
    if (activeNoteInstances_[index] == 0) return;
    --activeNoteInstances_[index];
    --activeTrackInstances_[static_cast<std::size_t>(note.track)];
    removePitch(note.channel, note.pitch, offset, context, emit);
}

void MidiScheduler::addPitch(int channel, int pitch, int velocity, int offset,
                             void* context, Emit emit, int instances) noexcept {
    if (instances <= 0) return;
    for (std::size_t i = 0; i < activeCount_; ++i) {
        if (active_[i].channel == channel && active_[i].pitch == pitch) {
            const bool wasSilent = active_[i].count == 0;
            active_[i].count = std::min(static_cast<int>(kMaxNotes), active_[i].count + instances);
            if (wasSilent && emit != nullptr) emit(context, offset, channel, pitch, velocity);
            return;
        }
    }
    if (activeCount_ == active_.size()) return;
    active_[activeCount_++] = {channel, pitch, std::min<int>(instances, static_cast<int>(kMaxNotes))};
    if (emit != nullptr) emit(context, offset, channel, pitch, velocity);
}

void MidiScheduler::removePitch(int channel, int pitch, int offset,
                                void* context, Emit emit) noexcept {
    for (std::size_t i = 0; i < activeCount_; ++i) {
        ActivePitch& active = active_[i];
        if (active.channel != channel || active.pitch != pitch) continue;
        if (--active.count <= 0) {
            if (emit != nullptr) emit(context, offset, channel, pitch, 0);
            active_[i] = active_[--activeCount_];
        }
        return;
    }
}

void MidiScheduler::chase(const Sequence* sequence, double ppq, int offset,
                          void* context, Emit emit) noexcept {
    if (sequence == nullptr || !std::isfinite(sequence->lengthPpq) || sequence->lengthPpq <= 0.0 || ppq < 0.0)
        return;
    const std::size_t count = std::min(sequence->notes.size(), kMaxNotes);
    const double length = sequence->lengthPpq;
    for (std::size_t i = 0; i < count; ++i) {
        const Note& note = sequence->notes[i];
        if (!usable(note)) continue;
        int instances = 0;
        if (!sequence->repeat) {
            instances = ppq > note.startPpq + kEpsilon && ppq < note.endPpq - kEpsilon ? 1 : 0;
        } else {
            const double last = std::ceil((ppq - kEpsilon - note.startPpq) / length) - 1.0;
            const double first = std::floor((ppq + kEpsilon - note.endPpq) / length) + 1.0;
            const double k = std::max(0.0, first);
            if (last >= k) {
                const double amount = last - k + 1.0;
                instances = static_cast<int>(std::min(amount, static_cast<double>(kMaxNotes)));
            }
        }
        if (instances > 0) startNote(note, i, offset, context, emit, instances);
    }
}

void MidiScheduler::processSegment(const Sequence* sequence, double start, double end,
                                  double ppqPerSample, double baseSamplePosition,
                                  int frames, void* context, Emit emit) noexcept {
    if (sequence == nullptr || end <= start || ppqPerSample <= 0.0) return;
    std::array<Event, kMaxEvents> events;
    std::size_t eventCount = 0;
    const std::size_t count = std::min(sequence->notes.size(), kMaxNotes);
    const double length = sequence->lengthPpq;
    const bool repeating = sequence->repeat && std::isfinite(length) && length > 0.0;

    for (std::size_t i = 0; i < count; ++i) {
        const Note& note = sequence->notes[i];
        if (!usable(note)) continue;
        for (int edge = 0; edge < 2; ++edge) {
            const double base = edge == 0 ? note.startPpq : note.endPpq;
            double cycle = 0.0;
            if (repeating) {
                cycle = std::max(0.0, std::ceil((start - kEpsilon - base) / length));
            } else if (start > base + kEpsilon) {
                continue;
            }
            const double position = base + cycle * length;
            if (position < start - kEpsilon || position >= end - kEpsilon) continue;
            if (eventCount == events.size()) break;
            events[eventCount++] = {position, static_cast<int>(i), edge == 0 ? note.velocity : 0};
        }
    }
    std::sort(events.begin(), events.begin() + static_cast<std::ptrdiff_t>(eventCount),
              [](const Event& a, const Event& b) {
                  if (a.position != b.position) return a.position < b.position;
                  return a.velocity < b.velocity;
              });
    for (std::size_t i = 0; i < eventCount; ++i) {
        const Event& event = events[i];
        const int offset = eventOffset(baseSamplePosition + (event.position - start) / ppqPerSample, frames);
        const auto index = static_cast<std::size_t>(event.noteIndex);
        const Note& note = sequence->notes[index];
        if (event.velocity > 0)
            startNote(note, index, offset, context, emit);
        else
            endNote(note, index, offset, context, emit);
    }
}

void MidiScheduler::process(const Sequence* sequence, const HostTime& host, int frames,
                            double sampleRate, void* context, Emit emit) {
    processRange(sequence, host, frames, sampleRate, 0.0, static_cast<double>(frames), context, emit);
}

void MidiScheduler::processRange(const Sequence* sequence, const HostTime& host, int frames,
                                 double sampleRate, double firstSample, double endSample, void* context, Emit emit) {
    if (endSample <= firstSample) return;
    const int firstOffset = eventOffset(firstSample, frames);
    const bool validSequence = sequence != nullptr && std::isfinite(sequence->lengthPpq) &&
                               sequence->lengthPpq > 0.0;
    if (!validSequence) sequence = nullptr;
    const bool looping = validLoop(host);
    const double ppqPerSample = host.bpm / (60.0 * sampleRate);
    const double blockPpq = (endSample - firstSample) * ppqPerSample;
    const bool canRun = sequence != nullptr && canPlay(host, ppqPerSample, blockPpq);
    const bool changed = sequence != sequence_;
    const bool explicitFlush = flushRequested_;
    const bool chaseAfterFlush = chaseAfterFlush_;
    bool discontinuity = !wasPlaying_ || !haveExpectedPpq_ || changed || explicitFlush;
    if (wasPlaying_ && haveExpectedPpq_) {
        const double tolerance = std::max(1.0e-5, host.bpm / (60.0 * std::max(1.0, sampleRate)) * 2.0);
        const double reportedPpq = looping
            ? normalizedPpq(host.ppq, true, host.loopStartPpq, host.loopEndPpq)
            : host.ppq;
        if (std::abs(reportedPpq - expectedPpq_) > tolerance || looping != expectedLooping_ ||
            (looping && (std::abs(host.loopStartPpq - expectedLoopStart_) > kEpsilon || std::abs(host.loopEndPpq - expectedLoopEnd_) > kEpsilon)))
            discontinuity = true;
    }
    flushRequested_ = false;
    chaseAfterFlush_ = false;

    if (!canRun) {
        flush(firstOffset, context, emit);
        sequence_ = sequence;
        wasPlaying_ = false;
        haveExpectedPpq_ = false;
        pendingLoopWrap_ = false;
        pendingReconcile_ = false;
        return;
    }

    const bool tooManyCycles = sequence->repeat &&
        blockPpq / sequence->lengthPpq > static_cast<double>(kMaxSequenceSegmentsPerBlock);
    double current = looping ? normalizedPpq(host.ppq, true, host.loopStartPpq, host.loopEndPpq) : host.ppq;
    if (discontinuity) {
        flush(firstOffset, context, emit);
        if ((!explicitFlush || chaseAfterFlush) && !tooManyCycles) chase(sequence, current, firstOffset, context, emit);
    } else if (pendingLoopWrap_) {
        flush(firstOffset, context, emit);
        if (!tooManyCycles) chase(sequence, current, firstOffset, context, emit);
    } else if (pendingReconcile_) {
        if (!tooManyCycles) chase(sequence, current, firstOffset, context, emit);
    }
    pendingLoopWrap_ = false;
    pendingReconcile_ = false;

    double remaining = blockPpq;
    double elapsed = 0.0;
    int wraps = 0;
    int sequenceSegments = 0;
    if (tooManyCycles) {
        flush(firstOffset, context, emit);
        current = advancePpq(current, remaining, looping, host.loopStartPpq, host.loopEndPpq);
        remaining = 0.0;
        pendingReconcile_ = true;
    }
    while (remaining > kEpsilon) {
        if (looping && current >= host.loopEndPpq - kEpsilon) {
            if (++wraps > kMaxHostWrapsPerBlock) {
                const int offset = eventOffset(firstSample + elapsed / ppqPerSample, frames);
                flush(offset, context, emit);
                current = advancePpq(current, remaining, true, host.loopStartPpq, host.loopEndPpq);
                pendingReconcile_ = true;
                remaining = 0.0;
                break;
            }
            const int offset = eventOffset(firstSample + elapsed / ppqPerSample, frames);
            flush(offset, context, emit);
            current = host.loopStartPpq;
            chase(sequence, current, offset, context, emit);
        }

        double chunk = remaining;
        if (looping) chunk = std::min(chunk, host.loopEndPpq - current);
        const double segmentEnd = current + chunk;
        while (current < segmentEnd - kEpsilon) {
            if (++sequenceSegments > kMaxSequenceSegmentsPerBlock) {
                const int offset = eventOffset(firstSample + elapsed / ppqPerSample, frames);
                flush(offset, context, emit);
                current = advancePpq(current, remaining, looping, host.loopStartPpq, host.loopEndPpq);
                pendingReconcile_ = true;
                remaining = 0.0;
                break;
            }
            double next = segmentEnd;
            if (sequence->repeat) {
                const double cycleBoundary = (std::floor(current / sequence->lengthPpq + kEpsilon) + 1.0) *
                                             sequence->lengthPpq;
                if (cycleBoundary > current + kEpsilon) next = std::min(next, cycleBoundary);
            }
            const double baseSamplePosition = firstSample + elapsed / ppqPerSample;
            processSegment(sequence, current, next, ppqPerSample, baseSamplePosition,
                           frames, context, emit);
            const double advance = next - current;
            current = next;
            remaining -= advance;
            elapsed += advance;
        }
        if (remaining <= kEpsilon) break;
        if (looping && current >= host.loopEndPpq - kEpsilon) {
            if (++wraps > kMaxHostWrapsPerBlock) continue;
            const int offset = eventOffset(firstSample + elapsed / ppqPerSample, frames);
            flush(offset, context, emit);
            current = host.loopStartPpq;
            chase(sequence, current, offset, context, emit);
        }
    }

    pendingLoopWrap_ = looping && remaining <= kEpsilon && current >= host.loopEndPpq - kEpsilon;
    expectedPpq_ = pendingLoopWrap_
        ? host.loopStartPpq
        : looping ? normalizedPpq(current, true, host.loopStartPpq, host.loopEndPpq) : current;
    expectedLooping_ = looping;
    expectedLoopStart_ = host.loopStartPpq;
    expectedLoopEnd_ = host.loopEndPpq;
    sequence_ = sequence;
    wasPlaying_ = true;
    haveExpectedPpq_ = true;
}

PlaybackScheduler::PlaybackScheduler() {
    audition_.notes.reserve(maxNotes);
}

void PlaybackScheduler::stopAudition(int id) noexcept {
    pending_ = nullptr;
    pendingStartsNextBlock_ = false;
    auditioning_ = false;
    requestId_ = id;
}

void PlaybackScheduler::render(const Sequence* main, const HostTime& host, int frames, double sampleRate,
                               double firstSample, double endSample, void* context, MidiScheduler::Emit emit) {
    if (endSample <= firstSample) return;
    const double ppqPerSample = host.bpm / (60.0 * sampleRate);
    if (auditioning_) {
        const double finish = audition_.repeat ? endSample
            : firstSample + std::max(0.0, audition_.lengthPpq - auditionPpq_) / ppqPerSample;
        const double end = std::min(endSample, finish);
        auto local = host;
        local.looping = false;
        local.ppq = auditionPpq_;
        scheduler_.processRange(&audition_, local, frames, sampleRate, firstSample, end, context, emit);
        auditionPpq_ += (end - firstSample) * ppqPerSample;
        firstSample = end;
        // A transition falling after the final sample belongs to the next callback.
        if (finish >= endSample - kEpsilon || std::ceil(finish - kEpsilon) >= frames) return;
        auditioning_ = false;
    }

    auto positioned = host;
    const bool looping = validLoop(host);
    const double ppq = normalizedPpq(host.ppq, looping, host.loopStartPpq, host.loopEndPpq);
    positioned.ppq = advancePpq(ppq, firstSample * ppqPerSample, looping, host.loopStartPpq, host.loopEndPpq);
    scheduler_.processRange(main, positioned, frames, sampleRate, firstSample, endSample, context, emit);
}

void PlaybackScheduler::process(const Sequence* main, const AuditionRequest* request, const HostTime& host,
                                int frames, double sampleRate, void* context, MidiScheduler::Emit emit) {
    if (frames <= 0) return;
    const double ppqPerSample = host.bpm / (60.0 * sampleRate);
    if (!canPlay(host, ppqPerSample, static_cast<double>(frames) * ppqPerSample)) {
        stopAudition();
        scheduler_.process(nullptr, host, frames, sampleRate, context, emit);
        return;
    }
    if (request != nullptr) {
        if (request->sequence.lengthPpq <= 0.0) {
            stopAudition(request->id);
        } else {
            requestId_ = request->id;
            pending_ = request;
            pendingStartsNextBlock_ = false;
        }
    }

    double transition = 0.0;
    if (pending_ != nullptr) {
        if (pending_->nextBar && !pendingStartsNextBlock_) {
            transition = nextBarDistance(host) / ppqPerSample;
            if (transition >= frames - kEpsilon) {
                render(main, host, frames, sampleRate, 0.0, frames, context, emit);
                return;
            }
        }
        render(main, host, frames, sampleRate, 0.0, transition, context, emit);
        if (std::ceil(transition - kEpsilon) >= frames) {
            pendingStartsNextBlock_ = true;
            return;
        }
        audition_.lengthPpq = pending_->sequence.lengthPpq;
        audition_.repeat = pending_->sequence.repeat;
        const auto& notes = pending_->sequence.notes;
        audition_.notes.assign(notes.begin(), notes.begin() + std::min(notes.size(), static_cast<std::size_t>(maxNotes)));
        auditionPpq_ = 0.0;
        auditioning_ = true;
        pending_ = nullptr;
        pendingStartsNextBlock_ = false;
        scheduler_.requestFlush(true);
    }
    render(main, host, frames, sampleRate, transition, frames, context, emit);
}

} // namespace melody
