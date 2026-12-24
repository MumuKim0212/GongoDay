import { startTransition, type SubmitEvent } from "react";

// React resets a form once its action has run, even when the server answered with an error or the default
// value is outdated by then. Submitting by hand keeps what the user entered.
// Pass the same action to <form action> as well, so the form works before the page is hydrated.
export function submitWith(action: (data: FormData) => void) {
  return (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  };
}
