#include "PluginProcessor.h"
#include "PluginEditor.h"

namespace {
constexpr unsigned auditioningBit = 1u << 2;
constexpr unsigned auditionPendingBit = 1u << 3;
constexpr unsigned requestShift = 4;
}

MelodyMateProcessor::MelodyMateProcessor()
    : AudioProcessor(BusesProperties().withOutput("Silent output", juce::AudioChannelSet::stereo(), true)) {}
void MelodyMateProcessor::prepareToPlay(double sampleRate, int) {
    rate = sampleRate;
    scheduler.requestFlush(true);
}
bool MelodyMateProcessor::isBusesLayoutSupported(const BusesLayout& layout) const {
    return layout.getMainInputChannelSet().isDisabled() && layout.getMainOutputChannelSet() == juce::AudioChannelSet::stereo();
}
void MelodyMateProcessor::processBlock(juce::AudioBuffer<float>& audio, juce::MidiBuffer& midi) {
    juce::ScopedNoDenormals noDenormals;
    audio.clear();
    // The compatibility input bus does not trigger or pass through host notes.
    midi.clear();
    melody::HostTime host;
    if (auto* playHead = getPlayHead()) {
        if (const auto position = playHead->getPosition()) {
            const auto ppq = position->getPpqPosition(), bpm = position->getBpm();
            if (ppq && bpm) {
                host.valid = std::isfinite(*ppq) && std::isfinite(*bpm) && *bpm > 0;
                host.ppq = *ppq;
                host.bpm = *bpm;
                host.playing = position->getIsPlaying();
                if (const auto loop = position->getLoopPoints()) {
                    host.looping = position->getIsLooping();
                    host.loopStartPpq = loop->ppqStart;
                    host.loopEndPpq = loop->ppqEnd;
                }
            }
        }
    }
    hostValid.store(host.valid, std::memory_order_relaxed);
    hostPlaying.store(host.playing, std::memory_order_relaxed);
    hostPpq.store(host.ppq, std::memory_order_relaxed);
    hostBpm.store(host.bpm, std::memory_order_relaxed);
    processPlayback(host, audio.getNumSamples(), midi);
}
void MelodyMateProcessor::processPlayback(const melody::HostTime& host, int frames, juce::MidiBuffer& midi) {
    if (frames <= 0) return;
    bool newRequest = false;
    const auto* request = state.auditionMailbox.acquire(&newRequest);
    const auto* sequence = state.mailbox.acquire();
    const bool clear = panic.exchange(false);
    if (clear) {
        scheduler.stopAudition();
        scheduler.requestFlush();
        activityFrames.fill(0);
    }
    scheduler.process(sequence, newRequest ? request : nullptr, host, frames, rate, &midi,
        [](void* context, int offset, int channel, int pitch, int velocity) {
            auto& buffer = *static_cast<juce::MidiBuffer*>(context);
            buffer.addEvent(velocity == 0 ? juce::MidiMessage::noteOff(channel, pitch)
                : juce::MidiMessage::noteOn(channel, pitch, static_cast<juce::uint8>(velocity)), offset);
        });
    const unsigned activity = scheduler.takeActivity();
    unsigned status = 0;
    for (std::size_t track = 0; track < activityFrames.size(); ++track) {
        auto& remaining = activityFrames[track];
        const unsigned bit = 1u << track;
        if (!host.valid || !host.playing)
            remaining = 0;
        else if ((activity & bit) != 0)
            remaining = static_cast<int>(std::clamp(rate * 0.075, 1.0, 1000000.0));
        else
            remaining = std::max(0, remaining - frames);
        if (remaining > 0) status |= bit;
    }
    if (scheduler.auditioning()) status |= auditioningBit;
    if (scheduler.auditionPending()) status |= auditionPendingBit;
    const auto requestId = static_cast<std::uint64_t>(scheduler.auditionRequestId());
    playbackStatus.store((requestId << requestShift) | status, std::memory_order_relaxed);
}
void MelodyMateProcessor::processBlockBypassed(juce::AudioBuffer<float>& audio, juce::MidiBuffer& midi) {
    audio.clear();
    midi.clear();
    processPlayback({}, audio.getNumSamples(), midi);
    hostPlaying.store(false);
}
juce::var MelodyMateProcessor::transportInfo() const {
    const auto status = playbackStatus.load(std::memory_order_relaxed);
    auto* object = new juce::DynamicObject();
    object->setProperty("valid", hostValid.load());
    object->setProperty("playing", hostPlaying.load());
    object->setProperty("ppq", hostPpq.load());
    object->setProperty("bpm", hostBpm.load());
    object->setProperty("melodyActive", (status & 1u) != 0);
    object->setProperty("chordsActive", (status & 2u) != 0);
    object->setProperty("auditioning", (status & auditioningBit) != 0);
    object->setProperty("auditionPending", (status & auditionPendingBit) != 0);
    object->setProperty("auditionRequestId", static_cast<int>(status >> requestShift));
    return object;
}
juce::AudioProcessorEditor* MelodyMateProcessor::createEditor() { return new MelodyMateEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new MelodyMateProcessor(); }
