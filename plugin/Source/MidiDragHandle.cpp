#include "MidiDragHandle.h"
#include "PluginConfig.h"

MidiDragHandle::MidiDragHandle() : TextButton("No melody notes") { setEnabled(false); }
void MidiDragHandle::setClip(const juce::MemoryBlock& bytes, const juce::String& filename) {
    if (data == bytes && clipName == filename) return;
    data = bytes;
    clipName = filename;
    chords = filename.endsWith("_Chords.mid");
    setEnabled(data.getSize() > 0);
    const juce::String track = chords ? "chords" : "melody";
    setButtonText(isEnabled() ? "Drag " + track + " MIDI" : chords ? "No chord notes" : "No melody notes");
    setTooltip(isEnabled() ? filename + "\nDrag this clip into your DAW." : "Add notes to this track to export a MIDI clip.");
    setMouseCursor(isEnabled() ? juce::MouseCursor::DraggingHandCursor : juce::MouseCursor::NormalCursor);
    repaint();
}
void MidiDragHandle::mouseDrag(const juce::MouseEvent& event) {
    if (started || !event.mods.isLeftButtonDown() || event.getDistanceFromDragStart() < melody::nativeDragThreshold || !isEnabled()) return;
    // Materialise only actual drags. A DAW can read the promised file after editor close.
    const auto directory = juce::File::getSpecialLocation(juce::File::tempDirectory)
        .getChildFile("MelodyMate-Clips").getChildFile(juce::Uuid().toString());
    const auto prepared = directory.getChildFile(clipName);
    if (directory.createDirectory().failed() || !prepared.replaceWithData(data.getData(), data.getSize())) {
        setTooltip("Could not write the MIDI clip. Check temporary folder permissions.");
        return;
    }
    started = juce::DragAndDropContainer::performExternalDragDropOfFiles({ prepared.getFullPathName() }, false, this);
    if (!started) {
        prepared.deleteFile();
        directory.deleteFile();
    }
}
void MidiDragHandle::paintButton(juce::Graphics& graphics, bool highlighted, bool down) {
    const auto accent = juce::Colour(chords ? melody::nativeChord : melody::nativeSignal);
    const auto bounds = getLocalBounds().toFloat().reduced(0.5f);
    graphics.setColour(juce::Colour(melody::nativeSurface));
    graphics.fillRoundedRectangle(bounds, 6.0f);
    graphics.setColour(accent.withAlpha(down ? 0.28f : highlighted ? 0.20f : 0.10f));
    graphics.fillRoundedRectangle(bounds, 6.0f);
    graphics.setColour(hasKeyboardFocus(true) ? accent : accent.withAlpha(isEnabled() ? 0.5f : 0.2f));
    graphics.drawRoundedRectangle(bounds, 6.0f, 1.0f);
    graphics.setColour(isEnabled() ? accent : juce::Colour(melody::nativeMuted));
    const float y = static_cast<float>(getHeight()) / 2.0f;
    for (int row = -1; row <= 1; ++row) {
        graphics.fillEllipse(10.0f, y + static_cast<float>(row * 4) - 1.0f, 2.0f, 2.0f);
        graphics.fillEllipse(14.0f, y + static_cast<float>(row * 4) - 1.0f, 2.0f, 2.0f);
    }
    graphics.setFont(juce::FontOptions(static_cast<float>(melody::nativeControlSize)));
    graphics.setColour(juce::Colour(isEnabled() ? melody::nativeText : melody::nativeMuted));
    graphics.drawText(getButtonText(), getLocalBounds().reduced(24, 0), juce::Justification::centred);
}
