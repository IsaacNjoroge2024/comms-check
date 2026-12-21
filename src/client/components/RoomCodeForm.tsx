import { useId } from 'react';
import { Button } from './Button.tsx';
import './RoomCodeForm.css';

export function RoomCodeForm() {
  const id = useId();
  return (
    <form className="cc-room-form" action="/play">
      <label className="cc-room-form__label" htmlFor={id}>
        Room code
      </label>
      <input
        id={id}
        className="cc-room-form__input"
        name="room"
        required
        minLength={4}
        maxLength={4}
        pattern="[A-Za-z0-9]{4}"
        title="The 4 letters and numbers on the screen"
        autoComplete="off"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        placeholder="K7QM"
      />
      <Button type="submit">Join</Button>
    </form>
  );
}
