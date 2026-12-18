import { Component, type ReactNode } from "react";
import { translate } from "./i18n";
import { useStore } from "./store";

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/** A broken screen should not take the map down with it. */
export class RouteBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const t = (key: "somethingWrong" | "tryAgain") => translate(useStore.getState().lang, key);
    return (
      <div className="flex flex-col items-start gap-3 px-4 py-6">
        <p className="text-on-surface">{t("somethingWrong")}</p>
        <button
          type="button"
          onClick={() => this.setState({ failed: false })}
          className="state h-10 rounded-full bg-primary px-5 text-sm font-medium text-on-primary"
        >
          {t("tryAgain")}
        </button>
      </div>
    );
  }
}
