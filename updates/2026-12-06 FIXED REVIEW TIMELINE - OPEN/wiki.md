# Fixed review timeline: wiki

- **A view that follows playback and a view that frames a question fight.** Paging at 90 % is right for watching the
  whole video and wrong for review, where the view belongs to the block. Pick one owner per mode.
- **Patches like "+1 so it doesn't page at 90 %" are a smell**: the rule beneath was wrong for that mode.
- **A mode shouldn't make selections of its own** if a key acts on the selection: review's auto-ring made ⌫ mean
  "put back" when the user meant "cut what I selected".
- **Group by the user's model, not a cap**: the user sees cuts whose windows touch as one thing, however many.
